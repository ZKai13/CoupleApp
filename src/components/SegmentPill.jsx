// 分页按钮的白色底块:换分页时滑过去(而不是直接跳)。
// 用法:外面那一排加 className="seg-track",里面放 <SegmentPill index={第几个} count={一共几个} />
// 每个按钮一样宽(flex: 1),外面 padding 4px、按钮之间 2px(和现在的分页样式一样)
function SegmentPill({ index, count }) {
  if (index < 0) return null
  return <span className="seg-pill" style={{ '--n': count, transform: `translateX(calc(${index} * (100% + 2px)))` }} aria-hidden="true" />
}

export default SegmentPill
