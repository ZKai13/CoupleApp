import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysTogether } from '../lib/dates'
import TopNav from '../components/TopNav'
import './More.css'

// 还没做的功能(对应 TODOLIST.md)。做好一个,就把它挪出这里,变成上面可以点的卡片
const COMING_SOON = [
  { icon: '📅', title: '日历' },
  { icon: '🌟', title: '心愿清单' },
  { icon: '🎲', title: '今天吃什么' },
  { icon: '😊', title: '今日心情' },
  { icon: '📷', title: '相册' },
]

function More() {
  const [todoCount, setTodoCount] = useState(null)
  const [startDate, setStartDate] = useState(null)
  const [feedbackCount, setFeedbackCount] = useState(null)

  // 只数一下"还没买"有几样,不用把整张清单拿下来
  useEffect(() => {
    supabase
      .from('shopping_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_bought', false)
      .then(({ count }) => setTodoCount(count))
  }, [])

  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('date')
      .eq('is_main', true)
      .maybeSingle()
      .then(({ data }) => setStartDate(data?.date ?? null))
  }, [])

  useEffect(() => {
    supabase
      .from('feedback')
      .select('*', { count: 'exact', head: true })
      .eq('is_done', false)
      .then(({ count }) => setFeedbackCount(count))
  }, [])

  const shoppingHint =
    todoCount === null ? ' ' : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`
  const togetherHint = startDate ? `在一起第 ${daysTogether(startDate)} 天` : ' '
  const feedbackHint =
    feedbackCount === null ? ' ' : feedbackCount === 0 ? '没有待处理的' : `${feedbackCount} 条待处理`

  return (
    <div className="more-page">
      <TopNav left={<span className="top-nav-title">更多</span>} />

      <div className="more-grid">
        <Link to="/shopping" className="more-card">
          <span className="more-card-icon">🛒</span>
          <span className="more-card-title">购物清单</span>
          <span className="more-card-hint">{shoppingHint}</span>
        </Link>

        <Link to="/anniversary" className="more-card">
          <span className="more-card-icon">💝</span>
          <span className="more-card-title">纪念日</span>
          <span className="more-card-hint">{togetherHint}</span>
        </Link>

        <Link to="/feedback" className="more-card">
          <span className="more-card-icon">📮</span>
          <span className="more-card-title">意见单</span>
          <span className="more-card-hint">{feedbackHint}</span>
        </Link>

        {COMING_SOON.map((feature) => (
          <div key={feature.title} className="more-card is-soon" aria-disabled="true">
            <span className="more-card-icon">{feature.icon}</span>
            <span className="more-card-title">{feature.title}</span>
            <span className="more-card-badge">即将推出</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default More
