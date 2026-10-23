import './TopNav.css'

// 每个页面顶部的白色栏:left 放左边的内容,right 放右边的内容
// 页面本身要有 padding: 0 var(--gutter),这样分隔线才能贴满屏幕宽度
function TopNav({ left, right }) {
  return (
    <nav className="top-nav">
      <div className="top-nav-side">{left}</div>
      <div className="top-nav-side">{right}</div>
    </nav>
  )
}

export default TopNav
