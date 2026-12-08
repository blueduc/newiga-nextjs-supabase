import type { AiCitation } from '@/types';

/** `/api/ask` 流式响应里的一条事件，按 NDJSON 逐行传输。 */
export type AskStreamEvent =
  | { type: 'progress'; message: string }
  | { type: 'retrieved'; citations: AiCitation[] }
  | { type: 'delta'; text: string }
  | { type: 'done'; citations: AiCitation[]; retrievalOnly: boolean }
  | { type: 'error'; error: string };

function createLineParser(onLine: (line: string) => void) {
  let buffer = '';
  return function push(chunk: string) {
    buffer += chunk;
    let index = buffer.indexOf('\n');
    while (index >= 0) {
      onLine(buffer.slice(0, index).replace(/\r$/, ''));
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf('\n');
    }
  };
}

/**
 * 增量解析 SSE。喂进任意切分的 chunk，返回这次能凑出的完整 `data:` 负载
 * （已去掉前缀，未解析 JSON）。不完整的行会留在缓冲里等下一个 chunk。
 */
export function createSseParser() {
  const payloads: string[] = [];
  const push = createLineParser((line) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (data) payloads.push(data);
  });
  return function feed(chunk: string): string[] {
    payloads.length = 0;
    push(chunk);
    return payloads.slice();
  };
}

export function isStreamDone(payload: string) {
  return payload.trim() === '[DONE]';
}

/** 从一条 SSE 负载里取出正文增量；结束标记、坏 JSON、思考帧都返回空串。 */
export function extractStreamDelta(payload: string): string {
  if (!payload || isStreamDone(payload)) return '';
  try {
    const parsed = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: unknown } }>;
    };
    const content = parsed.choices?.[0]?.delta?.content;
    return typeof content === 'string' ? content : '';
  } catch {
    return '';
  }
}

export function encodeNdjson(event: AskStreamEvent) {
  return `${JSON.stringify(event)}\n`;
}

/** 增量解析 NDJSON，坏行跳过而不中断后续事件。 */
export function createNdjsonParser() {
  const events: AskStreamEvent[] = [];
  const push = createLineParser((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      events.push(JSON.parse(trimmed) as AskStreamEvent);
    } catch {
      // 坏行直接丢掉，后面的事件照常处理
    }
  });
  return function feed(chunk: string): AskStreamEvent[] {
    events.length = 0;
    push(chunk);
    return events.slice();
  };
}
