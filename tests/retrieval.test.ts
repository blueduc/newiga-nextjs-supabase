import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldReturnRetrievalOnly } from '../src/lib/retrieval.ts';

describe('shouldReturnRetrievalOnly', () => {
  it('判定为只找文件且确实命中了资料时，走纯检索分支', () => {
    assert.equal(shouldReturnRetrievalOnly(true, 3), true);
    assert.equal(shouldReturnRetrievalOnly(true, 1), true);
  });

  it('判定为只找文件但一条都没命中时，不要短路——继续生成回答', () => {
    assert.equal(shouldReturnRetrievalOnly(true, 0), false);
  });

  it('不是只找文件时，无论命中多少都要生成回答', () => {
    assert.equal(shouldReturnRetrievalOnly(false, 0), false);
    assert.equal(shouldReturnRetrievalOnly(false, 5), false);
  });
});
