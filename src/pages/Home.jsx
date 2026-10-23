import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import TopNav from '../components/TopNav'
import './Home.css'

function Home() {
  const [todoCount, setTodoCount] = useState(null)

  // 只数一下"还没买"有几样,不用把整张清单拿下来
  useEffect(() => {
    supabase
      .from('shopping_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_bought', false)
      .then(({ count }) => setTodoCount(count))
  }, [])

  const shoppingHint =
    todoCount === null ? ' ' : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`

  return (
    <div className="home-page">
      <TopNav
        left={
          <span className="top-nav-brand">
            <span className="top-nav-heart">♥</span> 我们的小窝
          </span>
        }
        right={
          <button className="top-nav-text-button" onClick={() => supabase.auth.signOut()}>
            退出登录
          </button>
        }
      />

      <header className="home-header">
        <h1 className="home-title">今天想做什么?</h1>
        <p className="home-subtitle">选一个,我们一起开始吧</p>
      </header>

      <div className="home-grid">
        <Link to="/shopping" className="home-card">
          <span className="home-card-icon">🛒</span>
          <span className="home-card-title">购物清单</span>
          <span className="home-card-hint">{shoppingHint}</span>
        </Link>

        <div className="home-card is-soon" aria-disabled="true">
          <span className="home-card-icon">💝</span>
          <span className="home-card-title">纪念日</span>
          <span className="home-card-badge">即将推出</span>
        </div>

        <div className="home-card is-soon" aria-disabled="true">
          <span className="home-card-icon">📅</span>
          <span className="home-card-title">日历</span>
          <span className="home-card-badge">即将推出</span>
        </div>
      </div>
    </div>
  )
}

export default Home
