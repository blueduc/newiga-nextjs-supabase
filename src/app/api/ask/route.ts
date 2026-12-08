import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { encodeNdjson } from '@/lib/stream';
import type { AskStreamEvent } from '@/lib/stream';
import { askDocuments } from '@/services/ai';
import type { FileRecord } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 90;

const ASK_ROUTE_TIMEOUT_MS = 85000;

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  let body: { question?: string; files?: FileRecord[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
  const question = body.question?.trim();
  const files = body.files ?? [];
  if (!question) return NextResponse.json({ error: '请输入问题' }, { status: 400 });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASK_ROUTE_TIMEOUT_MS);
  const abortFromClient = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener('abort', abortFromClient, { once: true });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(streamController) {
      // 响应头一旦发出就改不了状态码，所以失败也只能作为一条 error 事件推下去。
      const send = (event: AskStreamEvent) => {
        streamController.enqueue(encoder.encode(encodeNdjson(event)));
      };
      try {
        const result = await askDocuments(supabase, {
          question,
          files,
          signal: controller.signal,
          onProgress: (message) => send({ type: 'progress', message }),
          onRetrieved: (citations) => send({ type: 'retrieved', citations }),
          onAnswerDelta: (text) => send({ type: 'delta', text }),
        });
        send({
          type: 'done',
          citations: result.citations,
          retrievalOnly: Boolean(result.retrievalOnly),
        });
      } catch (error) {
        send({ type: 'error', error: error instanceof Error ? error.message : '生成失败' });
      } finally {
        clearTimeout(timer);
        request.signal.removeEventListener('abort', abortFromClient);
        streamController.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      // 让中间的反向代理不要缓冲，否则流式会被攒成一次性返回
      'X-Accel-Buffering': 'no',
    },
  });
}
