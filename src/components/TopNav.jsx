import { Link } from 'react-router-dom'
import './TopNav.css'
// 底部面板(sheet)的共用样式写在 UserMenu.css。每一页都有 TopNav,在这里载入,
// 直接打开任何一页(没先去过「更多」)面板也有样式
import './UserMenu.css'

// 每个页面最上面的大标题(没有背景、没有分隔线,直接写在页面上)。
// title:标题文字;backTo 填一个网址(比如 "/more")时,标题左边多一个圆形返回按钮,点了回到那一页;
// right 是放在最右边的东西(比如一个圆形小按钮,样式用 top-nav-action)
function TopNav({ title, backTo, right }) {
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
      {right && (
        <div className="top-nav-side">
          {right}
        </div>
      )}
    </header>
  )
}

export default TopNav
