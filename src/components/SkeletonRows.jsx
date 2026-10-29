// 列表的骨架屏:数据还没回来时,先放几行灰条占位(一行一行、中间有分隔线的那种列表)
// height = 每行多高(和真的那一行一样);lead = 左边圆圈多大(勾选框、头像、图标),0 = 没有;lines = 每行几行字
// className 可以借用页面自己列表的 class,外边距就和真列表一样

// 每行字的长短不一样,看起来才像真的内容
const WIDTHS = ['62%', '45%', '74%', '54%', '68%']

function SkeletonRows({ count = 4, height = 56, lead = 28, lines = 1, className = '' }) {
  return (
    <ul className={`skeleton-rows ${className}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="skeleton-row" style={{ minHeight: height }}>
          {lead > 0 && <span className="skeleton skeleton-lead" style={{ width: lead, height: lead }} />}
          <span className="skeleton-row-text">
            <span className="skeleton skeleton-line" style={{ width: WIDTHS[i % WIDTHS.length] }} />
            {lines > 1 && <span className="skeleton skeleton-line is-sub" />}
          </span>
        </li>
      ))}
    </ul>
  )
}

export default SkeletonRows
