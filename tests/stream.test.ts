import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createNdjsonParser,
  createSseParser,
  encodeNdjson,
  extractStreamDelta,
  isStreamDone,
} from '../src/lib/stream.ts';

describe('createSseParser', () => {
  it('解析单个完整的 data 行', () => {
    const push = createSseParser();
    assert.deepEqual(push('data: {"a":1}\n'), ['{"a":1}']);
  });

  it('一次到达多行时全部吐出', () => {
    const push = createSseParser();
    assert.deepEqual(push('data: one\ndata: two\ndata: three\n'), ['one', 'two', 'three']);
  });

  it('跨 chunk 被切断的行会拼回来', () => {
    const push = createSseParser();
    assert.deepEqual(push('data: {"cho'), []);
    assert.deepEqual(push('ices":[]}\n'), ['{"choices":[]}']);
  });

  it('没有换行结尾的残留不会提前吐出', () => {
    const push = createSseParser();
    assert.deepEqual(push('data: {"a":1}\ndata: incomplete'), ['{"a":1}']);
  });

  it('忽略空行、注释行和非 data 字段', () => {
    const push = createSseParser();
    assert.deepEqual(push('\n: heartbeat\nevent: message\ndata: payload\n\n'), ['payload']);
  });

  it('兼容 CRLF 换行', () => {
    const push = createSseParser();
    assert.deepEqual(push('data: {"a":1}\r\ndata: {"b":2}\r\n'), ['{"a":1}', '{"b":2}']);
  });

  it('兼容 data 后面没有空格的写法', () => {
    const push = createSseParser();
    assert.deepEqual(push('data:{"a":1}\n'), ['{"a":1}']);
  });
});

describe('isStreamDone', () => {
  it('识别结束标记', () => {
    assert.equal(isStreamDone('[DONE]'), true);
    assert.equal(isStreamDone(' [DONE] '), true);
  });

  it('普通负载不是结束标记', () => {
    assert.equal(isStreamDone('{"choices":[]}'), false);
  });
});

describe('extractStreamDelta', () => {
  it('取出 choices[0].delta.content', () => {
    assert.equal(extractStreamDelta('{"choices":[{"delta":{"content":"你好"}}]}'), '你好');
  });

  it('只有 role 的首帧返回空串', () => {
    assert.equal(extractStreamDelta('{"choices":[{"delta":{"role":"assistant"}}]}'), '');
  });

  it('只有 reasoning 的帧不算正文', () => {
    assert.equal(extractStreamDelta('{"choices":[{"delta":{"reasoning":"想一想"}}]}'), '');
  });

  it('结束标记返回空串', () => {
    assert.equal(extractStreamDelta('[DONE]'), '');
  });

  it('坏 JSON 不抛异常，返回空串', () => {
    assert.equal(extractStreamDelta('{not json'), '');
    assert.equal(extractStreamDelta(''), '');
  });

  it('没有 choices 时返回空串', () => {
    assert.equal(extractStreamDelta('{"id":"x"}'), '');
  });
});

describe('ndjson', () => {
  it('encode 出的每条事件以换行结尾', () => {
    assert.equal(encodeNdjson({ type: 'delta', text: 'hi' }), '{"type":"delta","text":"hi"}\n');
  });

  it('parser 能还原 encode 出来的事件', () => {
    const push = createNdjsonParser();
    const wire = encodeNdjson({ type: 'progress', message: '正在检索' }) + encodeNdjson({ type: 'delta', text: 'a' });
    assert.deepEqual(push(wire), [
      { type: 'progress', message: '正在检索' },
      { type: 'delta', text: 'a' },
    ]);
  });

  it('跨 chunk 切断的事件会拼回来', () => {
    const push = createNdjsonParser();
    assert.deepEqual(push('{"type":"del'), []);
    assert.deepEqual(push('ta","text":"x"}\n'), [{ type: 'delta', text: 'x' }]);
  });

  it('忽略空行，跳过坏行而不中断后续事件', () => {
    const push = createNdjsonParser();
    assert.deepEqual(push('\n{bad}\n{"type":"delta","text":"ok"}\n'), [{ type: 'delta', text: 'ok' }]);
  });

  it('文本里的换行经 encode/parse 往返不丢', () => {
    const push = createNdjsonParser();
    assert.deepEqual(push(encodeNdjson({ type: 'delta', text: 'a\nb' })), [{ type: 'delta', text: 'a\nb' }]);
  });
});
