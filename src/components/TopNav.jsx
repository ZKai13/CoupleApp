import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import './TopNav.css'
// 底部面板(sheet)的共用样式写在 UserMenu.css。每一页都有 TopNav,在这里载入,
// 直接打开任何一页(没先去过「更多」)面板也有样式
import './UserMenu.css'

// 每个页面最上面的大标题(没有背景、没有分隔线,直接写在页面上)。
// title:标题文字;
// back:标题左边多一个圆形返回按钮,回到刚刚那一页(没有上一页就回首页)。从"更多"面板进来的页面都用这个;
// backTo 填一个网址(比如 "/expenses")时,返回按钮固定回到那一页;
// right 是放在最右边的东西(比如一个圆形小按钮,样式用 top-nav-action)
// 往下滑、大标题滚出画面以后,上面会浮出一条玻璃小标题列(返回 + 标题);滑回顶端就收起来
function TopNav({ title, back, backTo, right }) {
  const navigate = useNavigate()
  const headerRef = useRef(null)
  const [floating, setFloating] = useState(false) // 大标题滚出画面了:上面浮出玻璃小标题列

  // 看大标题还在不在画面里(只在"进出"的那一下通知,不是每滚一下都算)
  useEffect(() => {
    const header = headerRef.current
    if (!header || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      setFloating(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  // react-router 在每一页的 history 记了 idx:大于 0 就表示有上一页可以回去
  function goBack() {
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/')
  }

  const arrow = (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3L5 8l5 5" />
    </svg>
  )

  const backButton = back ? (
    <button type="button" className="top-nav-back" aria-label="返回" onClick={goBack}>
      {arrow}
    </button>
  ) : backTo ? (
    <Link to={backTo} className="top-nav-back" aria-label="返回">
      {arrow}
    </Link>
  ) : null

  return (
    <>
    {/* 往下滑才出现的玻璃小标题列(DESIGN.md「玻璃层」) */}
    {/* 收着的时候里面是空的(画面上不会有两个返回按钮) */}
    <div className="top-nav-float" data-shown={floating} aria-hidden={!floating}>
      {floating && (
        <>
          {backButton}
          <span className="top-nav-float-title">{title}</span>
        </>
      )}
    </div>
    <header ref={headerRef} className="top-nav">
      <div className="top-nav-side">
        {backButton}
        <h1 className="top-nav-title">{title}</h1>
      </div>
      {right && (
        <div className="top-nav-side">
          {right}
        </div>
      )}
    </header>
    </>
  )
}

export default TopNav
