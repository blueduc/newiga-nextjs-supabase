/**
 * 是否走「只返回检索到的文件、不生成回答」这条分支。
 *
 * 查询改写只是个启发式分类器：像 `test` 这种没有信息量的问题也会被判成「只想找文件」。
 * 如果此时一条资料都没命中就直接短路，用户拿到的是空回答 + 空文件列表，看起来就像坏了。
 * 所以只有**确实检索到东西**时才走纯检索分支，否则退回正常问答（直接读文件生成回答）。
 */
export function shouldReturnRetrievalOnly(onlySearchFiles: boolean, matchedCount: number) {
  return onlySearchFiles && matchedCount > 0;
}
