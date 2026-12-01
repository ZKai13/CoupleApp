// 别的页面要"记成回忆"时,先把内容放这里,回忆页一打开就拿走(像接力棒,和 photoHandoff 一样)
// { title, tag, description, photoUrl }
let pending = null

export function handoffMemory(draft) {
  pending = draft
}

export function takeMemory() {
  const draft = pending
  pending = null
  return draft
}
