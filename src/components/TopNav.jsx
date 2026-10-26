import UserMenu from './UserMenu'
import './TopNav.css'

// 每个页面顶部的白色栏:left 放左边的内容,right(选填)放右边的按钮,showProfile 为 true 时最右边显示头像菜单(只有首页要)
// 页面本身要有 padding: 0 var(--gutter),这样分隔线才能贴满屏幕宽度
function TopNav({ left, right, showProfile = false }) {
  return (
    <nav className="top-nav">
      <div className="top-nav-side">{left}</div>
      <div className="top-nav-side">
        {right}
        {showProfile && <UserMenu />}
      </div>
    </nav>
  )
}

export default TopNav
