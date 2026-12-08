import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_MODEL_PREFERENCE, isImageFile, isTextFile } from "@/lib/constants";
import { getSupabaseUrl } from "@/lib/supabase/config";
import { buildChatRequestBody, resolveChatModel } from "@/lib/models";
import { createSseParser, extractStreamDelta, isStreamDone } from "@/lib/stream";
import { shouldReturnRetrievalOnly } from "@/lib/retrieval";
import { fetchWithTimeout, withTimeout } from "@/lib/async";
import type { AiCitation, FileRecord } from "@/types";
import { createSignedUrl, readTextFile } from "./files";

interface AskOptions {
  question: string;
  files: FileRecord[];
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  onRetrieved?: (citations: AiCitation[]) => void;
  /** 传了就走流式：每收到一段正文就回调一次，返回值仍然是完整回答。 */
  onAnswerDelta?: (text: string) => void;
}

interface QueryPlan {
  tags: string[];
  onlySearchFiles: boolean;
  targetType: "image" | "text" | "all";
}

type MessageContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

interface RagChunk {
  id: string;
  file_id: string;
  content: string;
  summary: string | null;
  tags: string[];
  matched_tags: string[];
  content_type: "text" | "image_description";
  metadata: { file_name?: string; source_path?: string };
  score: number;
}

interface SourceReference {
  ref: number;
  citation: AiCitation;
}

const DEFAULT_TIMEOUT_MS = 20000;
const QUERY_TAG_TIMEOUT_MS = 12000;
const CHAT_TIMEOUT_MS = 45000;
const FALLBACK_QUERY_PLAN: QueryPlan = {
  tags: [],
  onlySearchFiles: false,
  targetType: "all",
};

function reportProgress(
  message: string,
  onProgress?: (message: string) => void,
) {
  console.info(`[askDocuments] ${message}`);
  onProgress?.(message);
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("请求已取消");
}

async function extractQueryPlan(
  client: SupabaseClient,
  question: string,
): Promise<QueryPlan> {
  const { data, error } = await withTimeout<
    Awaited<ReturnType<typeof client.functions.invoke>>
  >(
    client.functions.invoke("processing-worker", {
      body: { action: "extract-query-tags", question },
    }),
    QUERY_TAG_TIMEOUT_MS,
    "抽取检索标签超时，请稍后重试",
  );
  if (error) throw error;
  const payload =
    (data as {
      tags?: string[];
      only_search_files?: boolean;
      target_type?: "image" | "text" | "all";
    } | null) || null;
  return {
    tags: (payload?.tags || []).filter(Boolean),
    onlySearchFiles: Boolean(payload?.only_search_files),
    targetType: payload?.target_type || "all",
  };
}

async function extractQueryPlanOrFallback(
  client: SupabaseClient,
  question: string,
): Promise<QueryPlan> {
  try {
    return await extractQueryPlan(client, question);
  } catch (error) {
    console.warn("抽取检索标签失败，降级为直接读取资料生成回答", error);
    return FALLBACK_QUERY_PLAN;
  }
}

async function searchTaggedChunks(
  client: SupabaseClient,
  question: string,
  tags: string[],
  targetType: QueryPlan["targetType"],
) {
  try {
    if (tags.length === 0) return [];
    const { data, error } = await withTimeout<
      Awaited<ReturnType<typeof client.rpc>>
    >(
      client.rpc("match_document_chunks", {
        query_tags: tags,
        query_text: question,
        match_count: 16,
        target_type: targetType,
      }),
      DEFAULT_TIMEOUT_MS,
      "检索资料标签超时，请稍后重试",
    );
    if (error) throw error;
    return (data || []) as RagChunk[];
  } catch (error) {
    console.warn("标签检索失败，回退到直接读取文件", error);
    return [];
  }
}

function pickDistinctChunks(chunks: RagChunk[], maxFiles = 12) {
  const picked: RagChunk[] = [];
  const seenFileIds = new Set<string>();
  for (const chunk of chunks) {
    if (seenFileIds.has(chunk.file_id)) continue;
    seenFileIds.add(chunk.file_id);
    picked.push(chunk);
    if (picked.length >= maxFiles) break;
  }
  return picked;
}

function extractUsedReferenceNumbers(answer: string) {
  const refs = new Set<number>();
  const matches = answer.matchAll(/【资料(\d+)】/g);
  for (const match of matches) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0) refs.add(value);
  }
  return refs;
}

function dedupeCitations(
  references: Array<SourceReference | (AiCitation & { refs?: number[] })>,
) {
  return Array.from(
    references
      .reduce((map, item) => {
        const citation = "citation" in item ? item.citation : item;
        const refs = "citation" in item ? [item.ref] : item.refs || [];
        const existing = map.get(citation.id);
        if (existing) {
          existing.refs = Array.from(
            new Set([...(existing.refs || []), ...refs]),
          ).sort((a, b) => a - b);
        } else {
          map.set(citation.id, {
            ...citation,
            refs: refs.slice().sort((a, b) => a - b),
          });
        }
        return map;
      }, new Map<string, AiCitation>())
      .values(),
  );
}

/** 读完 SSE 响应体，边读边把正文增量回调出去，最后返回拼好的完整回答。 */
async function readStreamedAnswer(
  response: Response,
  onAnswerDelta: (text: string) => void,
) {
  const body = response.body;
  if (!body) throw new Error("AI 返回了空的流式响应");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const feed = createSseParser();
  let answer = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const payload of feed(decoder.decode(value, { stream: true }))) {
        if (isStreamDone(payload)) continue;
        const delta = extractStreamDelta(payload);
        if (!delta) continue;
        answer += delta;
        onAnswerDelta(delta);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return answer;
}

export async function askDocuments(
  client: SupabaseClient,
  { question, files, signal, onProgress, onRetrieved, onAnswerDelta }: AskOptions,
) {
  throwIfAborted(signal);
  reportProgress("正在检查登录状态...", onProgress);
  const {
    data: { session },
  } = await withTimeout<Awaited<ReturnType<typeof client.auth.getSession>>>(
    client.auth.getSession(),
    DEFAULT_TIMEOUT_MS,
    "获取登录状态超时，请刷新页面后重试",
  );
  if (!session) throw new Error("请先登录后再使用资料问答");
  const supabaseUrl = getSupabaseUrl();
  if (!supabaseUrl) throw new Error("请配置 NEXT_PUBLIC_SUPABASE_URL");
  if (files.length === 0)
    throw new Error("当前资料范围暂无可用文件，请先上传资料或切换资料范围");

  throwIfAborted(signal);
  reportProgress("正在理解问题意图...", onProgress);
  const queryPlan = await extractQueryPlanOrFallback(client, question);
  const allowedFileIds = new Set(files.map((file) => file.id));

  const references: SourceReference[] = [];
  let nextRef = 1;
  const content: MessageContentPart[] = [
    {
      type: "text",
      text: `请基于以下资料回答问题。

要求：
1. 只能依据给出的资料作答，不要编造资料来源。
2. 在使用某条资料的信息时，请在对应句子末尾标注它的编号，格式必须是：【资料N】。
3. 不要自己编造文件名，也不要在文末额外罗列“引用文件”清单。
4. 没有使用到的资料不要引用它的编号。
5. 回答保持简洁。

用户问题：${question}`,
    },
  ];

  throwIfAborted(signal);
  reportProgress("正在检索相关资料...", onProgress);
  const matchedChunks = pickDistinctChunks(
    (
      await searchTaggedChunks(
        client,
        question,
        queryPlan.tags,
        queryPlan.targetType,
      )
    ).filter((chunk) => allowedFileIds.has(chunk.file_id)),
    12,
  );
  if (matchedChunks.length > 0) {
    reportProgress(
      `已命中 ${matchedChunks.length} 个资料文件，正在整理摘要上下文...`,
      onProgress,
    );
    for (const chunk of matchedChunks) {
      const citation: AiCitation = {
        id: chunk.file_id,
        name: chunk.metadata.file_name || "标签检索片段",
        path: chunk.metadata.source_path || chunk.file_id,
        type: chunk.content_type === "image_description" ? "image" : "text",
        bucket: "user-files",
      };
      const ref = nextRef++;
      references.push({ ref, citation });
      content.push({
        type: "text",
        text: `\n【资料${ref}】 file_id: ${chunk.file_id}\n匹配标签：${chunk.matched_tags.join("、")}\n标签：${chunk.tags.join("、")}\n摘要：\n${(chunk.summary || "").slice(0, 1200) || "暂无摘要"}\n内容片段：\n${(chunk.content || "").slice(0, 3200) || "暂无内容片段"}`,
      });
    }
    onRetrieved?.(dedupeCitations(references));
  }

  if (shouldReturnRetrievalOnly(queryPlan.onlySearchFiles, matchedChunks.length)) {
    return {
      answer: "",
      citations: dedupeCitations(references),
      retrievalOnly: true,
    };
  }

  for (const file of matchedChunks.length > 0 ? [] : files.slice(0, 12)) {
    throwIfAborted(signal);
    if (isTextFile(file.mime_type)) {
      reportProgress(`正在读取文件：${file.name}`, onProgress);
      const text = await withTimeout(
        readTextFile(client, file),
        DEFAULT_TIMEOUT_MS,
        `读取文件超时：${file.name}`,
      );
      const citation: AiCitation = {
        id: file.id,
        name: file.name,
        path: file.path,
        type: "text",
        bucket: file.bucket,
      };
      const ref = nextRef++;
      references.push({ ref, citation });
      content.push({
        type: "text",
        text: `\n【资料${ref}】 file_id: ${file.id}\n${text.slice(0, 3200)}`,
      });
    }
    if (isImageFile(file.mime_type)) {
      reportProgress(`正在生成图片链接：${file.name}`, onProgress);
      const url = await withTimeout(
        createSignedUrl(client, file),
        DEFAULT_TIMEOUT_MS,
        `生成图片链接超时：${file.name}`,
      );
      const citation: AiCitation = {
        id: file.id,
        name: file.name,
        path: file.path,
        type: "image",
        bucket: file.bucket,
      };
      const ref = nextRef++;
      references.push({ ref, citation });
      content.push({
        type: "text",
        text: `\n【资料${ref}】 图片文件 file_id: ${file.id}`,
      });
      content.push({ type: "image_url", image_url: { url } });
    }
  }

  throwIfAborted(signal);
  reportProgress("正在获取可用模型...", onProgress);
  const model = await resolveChatModel({
    baseUrl: supabaseUrl,
    accessToken: session.access_token,
    preferredId: AI_MODEL_PREFERENCE,
    signal,
  });

  throwIfAborted(signal);
  reportProgress(`正在请求 AI 生成回答（${model}）...`, onProgress);
  const response = await fetchWithTimeout(
    `${supabaseUrl}/v1/chat/completions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        buildChatRequestBody(model, [{ role: "user", content }], {
          stream: Boolean(onAnswerDelta),
        }),
      ),
      signal,
    },
    CHAT_TIMEOUT_MS,
    "AI 生成超时，请稍后重试",
  );

  if (!response.ok) throw new Error((await response.text()) || "AI 调用失败");
  const answer = onAnswerDelta
    ? (await readStreamedAnswer(response, onAnswerDelta)) || "没有生成回答"
    : ((await response.json()) as ChatCompletionResponse).choices?.[0]?.message
        ?.content || "没有生成回答";
  reportProgress("回答生成完成", onProgress);
  const usedRefs = extractUsedReferenceNumbers(answer);
  const activeReferences = references
    .filter((item) => usedRefs.has(item.ref))
    .map((item) => ({
      ...item.citation,
      refs: [item.ref],
    }));

  return {
    answer,
    citations: dedupeCitations(activeReferences),
    retrievalOnly: false,
  };
}
