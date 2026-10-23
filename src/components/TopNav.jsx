import UserMenu from './UserMenu'
import './TopNav.css'

// 每个页面顶部的白色栏:left 放左边的内容,右边固定是头像菜单
// 页面本身要有 padding: 0 var(--gutter),这样分隔线才能贴满屏幕宽度
function TopNav({ left }) {
  return (
    <nav className="top-nav">
      <div className="top-nav-side">{left}</div>
      <div className="top-nav-side">
        <UserMenu />
      </div>
    </nav>
  )
}

export default TopNav
