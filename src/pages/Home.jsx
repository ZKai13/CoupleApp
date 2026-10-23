import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysTogether } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Home.css'

function Home() {
  const { profile, partner, displayName, partnerName } = useProfile()
  const [todoCount, setTodoCount] = useState(null)
  const [startDate, setStartDate] = useState(null)

  // 只数一下"还没买"有几样,不用把整张清单拿下来
  useEffect(() => {
    supabase
      .from('shopping_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_bought', false)
      .then(({ count }) => setTodoCount(count))
  }, [])

  // 在一起那天,用来在卡片上显示"在一起第 N 天"
  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('date')
      .eq('is_main', true)
      .maybeSingle()
      .then(({ data }) => setStartDate(data?.date ?? null))
  }, [])

  const togetherHint = startDate ? `在一起第 ${daysTogether(startDate)} 天` : ' '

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
      />

      <header className="home-header">
        {/* 我和对方:两个头像并排,下面写名字 */}
        <div className="home-couple">
          <span className="home-couple-avatars">
            <Avatar url={profile.avatar_url} name={displayName} size={48} />
            {partner && <Avatar url={partner.avatar_url} name={partnerName} size={48} />}
          </span>
          <span className="home-couple-names">
            {partner ? `${displayName} & ${partnerName}` : displayName}
          </span>
        </div>
        <h1 className="home-title">今天想做什么?</h1>
        <p className="home-subtitle">选一个,我们一起开始吧</p>
      </header>

      <div className="home-grid">
        <Link to="/shopping" className="home-card">
          <span className="home-card-icon">🛒</span>
          <span className="home-card-title">购物清单</span>
          <span className="home-card-hint">{shoppingHint}</span>
        </Link>

        <Link to="/anniversary" className="home-card">
          <span className="home-card-icon">💝</span>
          <span className="home-card-title">纪念日</span>
          <span className="home-card-hint">{togetherHint}</span>
        </Link>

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
