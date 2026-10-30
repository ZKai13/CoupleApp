import { getCategory } from '../lib/categories'

// 记账分类的线条图标。图标颜色 = 这个分类的图表色(没有图表色的用正文色),
// 外面的圆角方块底色由 cat-xxx 这个 class 给(index.css 的 --cat-xxx)
function CategoryIcon({ value, size = 20 }) {
  const c = getCategory(value)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={c.slot ? `var(--chart-${c.value})` : 'var(--body)'}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={c.d} />
    </svg>
  )
}

export default CategoryIcon
