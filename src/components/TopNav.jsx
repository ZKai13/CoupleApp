import { Link } from 'react-router-dom'
import UserMenu from './UserMenu'
import './TopNav.css'

// 每个页面最上面的大标题(没有背景、没有分隔线,直接写在页面上)。
// title:标题文字;backTo 填一个网址(比如 "/more")时,标题左边多一个圆形返回按钮,点了回到那一页;
// right 是放在最右边的东西(比如一个圆形小按钮,样式用 top-nav-action);
// showProfile 为 true 时,最右边显示头像菜单(只有首页要)
function TopNav({ title, backTo, right, showProfile = false }) {
  return (
    <header className="top-nav">
      <div className="top-nav-side">
        {backTo && (
          <Link to={backTo} className="top-nav-back" aria-label="返回">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3L5 8l5 5" />
            </svg>
          </Link>
        )}
        <h1 className="top-nav-title">{title}</h1>
      </div>
      {(right || showProfile) && (
        <div className="top-nav-side">
          {right}
          {showProfile && <UserMenu />}
        </div>
      )}
    </header>
  )
}

export default TopNav
