import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  buildChatRequestBody,
  clearModelCache,
  fetchModels,
  parseModelList,
  resolveChatModel,
  selectChatModel,
} from '../src/lib/models.ts';

const BASE_URL = 'https://demo.supabase.example.com';
const ACCESS_TOKEN = 'test-access-token';

const GATEWAY_PAYLOAD = {
  object: 'list',
  data: [
    { id: 'bytedance/doubao-seed-2.1-pro', object: 'model', created: 1714982195, owned_by: 'ark' },
    { id: 'bytedance/doubao-seed-2.1-turbo', object: 'model', created: 1714982195, owned_by: 'ark' },
    { id: 'bytedance/doubao-seed-2.0-lite', object: 'model', created: 1714982195, owned_by: 'ark' },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface FetchCall {
  url: string;
  init: RequestInit;
}

function stubFetch(handler: (call: FetchCall) => Promise<Response> | Response) {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: String(input), init };
    calls.push(call);
    return await handler(call);
  }) as typeof fetch;
  return calls;
}

describe('parseModelList', () => {
  it('读取 AI-Gateway 的 {object:list, data:[...]} 响应并保持顺序', () => {
    assert.deepEqual(parseModelList(GATEWAY_PAYLOAD), [
      { id: 'bytedance/doubao-seed-2.1-pro', ownedBy: 'ark' },
      { id: 'bytedance/doubao-seed-2.1-turbo', ownedBy: 'ark' },
      { id: 'bytedance/doubao-seed-2.0-lite', ownedBy: 'ark' },
    ]);
  });

  it('兼容直接返回数组的响应', () => {
    assert.deepEqual(parseModelList([{ id: 'a' }, { id: 'b' }]), [
      { id: 'a', ownedBy: undefined },
      { id: 'b', ownedBy: undefined },
    ]);
  });

  it('丢弃没有可用 id 的条目并去掉两端空白', () => {
    const payload = { data: [{ id: '  a  ' }, { id: '' }, { id: '   ' }, { id: 42 }, { id: null }, {}, null, 'b'] };
    assert.deepEqual(parseModelList(payload), [{ id: 'a', ownedBy: undefined }]);
  });

  it('按 id 去重并保留首次出现的顺序', () => {
    const payload = { data: [{ id: 'a', owned_by: 'ark' }, { id: 'b' }, { id: 'a', owned_by: 'other' }] };
    assert.deepEqual(parseModelList(payload), [
      { id: 'a', ownedBy: 'ark' },
      { id: 'b', ownedBy: undefined },
    ]);
  });

  it('对非法 payload 返回空数组', () => {
    assert.deepEqual(parseModelList(null), []);
    assert.deepEqual(parseModelList('nope'), []);
    assert.deepEqual(parseModelList({ data: 'nope' }), []);
  });
});

describe('selectChatModel', () => {
  const models = parseModelList(GATEWAY_PAYLOAD);
  const ids = (list: string[]) => list.map((id) => ({ id }));

  it('优先使用列表里存在的指定模型', () => {
    assert.equal(selectChatModel(models, 'bytedance/doubao-seed-2.1-pro'), 'bytedance/doubao-seed-2.1-pro');
  });

  it('指定模型两端有空白时也能命中', () => {
    assert.equal(selectChatModel(models, '  bytedance/doubao-seed-2.0-lite  '), 'bytedance/doubao-seed-2.0-lite');
  });

  it('未指定模型时优先 turbo，即使 pro 排在网关列表更前面', () => {
    assert.equal(selectChatModel(models), 'bytedance/doubao-seed-2.1-turbo');
    assert.equal(selectChatModel(models, ''), 'bytedance/doubao-seed-2.1-turbo');
  });

  it('指定模型不在列表里时按优先级挑，而不是退回第一个', () => {
    assert.equal(selectChatModel(models, 'openai/gpt-4o'), 'bytedance/doubao-seed-2.1-turbo');
  });

  it('没有 turbo 时退到 lite', () => {
    const list = ids(['bytedance/doubao-seed-2.0-pro', 'bytedance/doubao-seed-2.0-lite', 'bytedance/doubao-seed-2.0-mini']);
    assert.equal(selectChatModel(list), 'bytedance/doubao-seed-2.0-lite');
  });

  it('没有 turbo 和 lite 时退到 mini', () => {
    const list = ids(['bytedance/doubao-seed-2.0-pro', 'bytedance/doubao-seed-2.0-code', 'bytedance/doubao-seed-2.0-mini']);
    assert.equal(selectChatModel(list), 'bytedance/doubao-seed-2.0-mini');
  });

  it('一个偏好档位都没命中时才退回网关列表第一个', () => {
    const list = ids(['vendor/model-a', 'vendor/model-b']);
    assert.equal(selectChatModel(list), 'vendor/model-a');
  });

  it('同一档位有多个时保持网关返回顺序', () => {
    const list = ids(['bytedance/doubao-seed-2.0-turbo', 'bytedance/doubao-seed-2.1-turbo']);
    assert.equal(selectChatModel(list), 'bytedance/doubao-seed-2.0-turbo');
  });

  it('优先级匹配不区分大小写', () => {
    assert.equal(selectChatModel(ids(['vendor/Model-PRO', 'vendor/Model-TURBO'])), 'vendor/Model-TURBO');
  });

  it('列表为空时抛出可读错误', () => {
    assert.throws(() => selectChatModel([]), /没有可用模型/);
  });
});

describe('buildChatRequestBody', () => {
  const messages = [{ role: 'user', content: 'hi' }];

  it('默认关掉深度思考', () => {
    assert.deepEqual(buildChatRequestBody('m', messages).thinking, { type: 'disabled' });
  });

  it('原样带上 model 和 messages，stream 默认 false', () => {
    const body = buildChatRequestBody('bytedance/doubao-seed-2.1-turbo', messages);
    assert.equal(body.model, 'bytedance/doubao-seed-2.1-turbo');
    assert.deepEqual(body.messages, messages);
    assert.equal(body.stream, false);
  });

  it('可以显式打开 stream', () => {
    assert.equal(buildChatRequestBody('m', messages, { stream: true }).stream, true);
  });

  it('没给 temperature 时不带这个字段', () => {
    assert.equal('temperature' in buildChatRequestBody('m', messages), false);
  });

  it('给了 temperature 就带上，包括 0', () => {
    assert.equal(buildChatRequestBody('m', messages, { temperature: 0.2 }).temperature, 0.2);
    assert.equal(buildChatRequestBody('m', messages, { temperature: 0 }).temperature, 0);
  });
});

describe('fetchModels', () => {
  beforeEach(() => clearModelCache());
  afterEach(() => clearModelCache());

  it('请求 /v1/models 并带上 Bearer token', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    const models = await fetchModels({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${BASE_URL}/v1/models`);
    assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${ACCESS_TOKEN}`);
    assert.deepEqual(models.map((model) => model.id), [
      'bytedance/doubao-seed-2.1-pro',
      'bytedance/doubao-seed-2.1-turbo',
      'bytedance/doubao-seed-2.0-lite',
    ]);
  });

  it('去掉 baseUrl 末尾多余的斜杠', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await fetchModels({ baseUrl: `${BASE_URL}//`, accessToken: ACCESS_TOKEN });
    assert.equal(calls[0].url, `${BASE_URL}/v1/models`);
  });

  it('缺少 baseUrl 或 token 时抛错且不发请求', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await assert.rejects(fetchModels({ baseUrl: '', accessToken: ACCESS_TOKEN }), /NEXT_PUBLIC_SUPABASE_URL/);
    await assert.rejects(fetchModels({ baseUrl: BASE_URL, accessToken: '' }), /登录/);
    assert.equal(calls.length, 0);
  });

  it('网关返回非 2xx 时把响应内容带进错误信息', async () => {
    stubFetch(() => new Response('{"error":{"message":"supabase instance not available"}}', { status: 401 }));
    await assert.rejects(
      fetchModels({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }),
      /supabase instance not available/,
    );
  });

  it('超时后抛出超时错误', async () => {
    stubFetch(
      (call) =>
        new Promise<Response>((_resolve, reject) => {
          call.init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    await assert.rejects(
      fetchModels({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN, timeoutMs: 10 }),
      /超时/,
    );
  });
});

describe('resolveChatModel', () => {
  beforeEach(() => clearModelCache());
  afterEach(() => clearModelCache());

  it('返回网关可用模型里优先级最高的那个', async () => {
    stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    assert.equal(
      await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }),
      'bytedance/doubao-seed-2.1-turbo',
    );
  });

  it('指定的模型在网关可用时优先使用它', async () => {
    stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    assert.equal(
      await resolveChatModel({
        baseUrl: BASE_URL,
        accessToken: ACCESS_TOKEN,
        preferredId: 'bytedance/doubao-seed-2.0-lite',
      }),
      'bytedance/doubao-seed-2.0-lite',
    );
  });

  it('同一个 baseUrl 只请求一次网关', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });
    await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });
    assert.equal(calls.length, 1);
  });

  it('并发调用共用同一个请求', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await Promise.all([
      resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }),
      resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }),
    ]);
    assert.equal(calls.length, 1);
  });

  it('不同 baseUrl 分别缓存', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });
    await resolveChatModel({ baseUrl: 'https://other.supabase.example.com', accessToken: ACCESS_TOKEN });
    assert.equal(calls.length, 2);
  });

  it('失败结果不进缓存，下次调用会重新请求', async () => {
    let attempt = 0;
    const calls = stubFetch(() => {
      attempt += 1;
      return attempt === 1 ? new Response('boom', { status: 500 }) : jsonResponse(GATEWAY_PAYLOAD);
    });
    await assert.rejects(resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }));
    assert.equal(
      await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }),
      'bytedance/doubao-seed-2.1-turbo',
    );
    assert.equal(calls.length, 2);
  });

  it('clearModelCache 之后会重新请求网关', async () => {
    const calls = stubFetch(() => jsonResponse(GATEWAY_PAYLOAD));
    await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });
    clearModelCache();
    await resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN });
    assert.equal(calls.length, 2);
  });

  it('网关没有任何可用模型时抛出可读错误', async () => {
    stubFetch(() => jsonResponse({ object: 'list', data: [] }));
    await assert.rejects(resolveChatModel({ baseUrl: BASE_URL, accessToken: ACCESS_TOKEN }), /没有可用模型/);
  });
});
