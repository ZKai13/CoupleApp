import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { today, todayStr } from '../lib/dates'
import { inviteCountdown } from '../lib/dateInvites'
import TopNav from '../components/TopNav'
import './More.css'

// 还没做的功能(对应 TODOLIST.md)。做好一个,就把它挪出这里,变成上面可以点的卡片
const COMING_SOON = [
  { icon: '📅', title: '日历' },
]

function More() {
  const { user } = useProfile()
  const [todoCount, setTodoCount] = useState(null)
  const [feedbackCount, setFeedbackCount] = useState(null)
  const [wishCount, setWishCount] = useState(null)
  const [nextDate, setNextDate] = useState(undefined) // 下一个约会的时间;undefined = 还在查,null = 没有
  const [gymDays, setGymDays] = useState(null) // 我这个月练了几天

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
      .from('feedback')
      .select('*', { count: 'exact', head: true })
      .eq('is_done', false)
      .then(({ count }) => setFeedbackCount(count))
  }, [])

  useEffect(() => {
    supabase
      .from('wishlist_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_done', false)
      .then(({ count }) => setWishCount(count))
  }, [])

  // 只拿最近的一个还没过的约会(今天的也算)
  useEffect(() => {
    supabase
      .from('date_invites')
      .select('starts_at')
      .gte('starts_at', today().toISOString())
      .order('starts_at')
      .limit(1)
      .then(({ data }) => setNextDate(data?.[0]?.starts_at ?? null))
  }, [])

  // 我这个月打卡了几天
  useEffect(() => {
    supabase
      .from('workouts')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('day', `${todayStr().slice(0, 7)}-01`)
      .then(({ count }) => setGymDays(count))
  }, [user.id])

  const gymHint = gymDays === null ? null : gymDays === 0 ? '这个月还没练' : `这个月练了 ${gymDays} 天`
  const dateHint = nextDate === undefined ? null : nextDate ? `下次:${inviteCountdown(nextDate)}` : '还没有约会'
  const wishHint =
    wishCount === null ? null : wishCount === 0 ? '没有待实现的' : `${wishCount} 个待实现`
  const shoppingHint =
    todoCount === null ? null : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`
  const feedbackHint =
    feedbackCount === null ? null : feedbackCount === 0 ? '没有待处理的' : `${feedbackCount} 条待处理`

  // 数字还没拿回来:小字的位置先放一条短短的灰条
  const hintSkeleton = <span className="skeleton more-hint-skeleton" aria-hidden="true" />

  return (
    <div className="more-page">
      <TopNav title="更多" />

      <div className="more-grid">
        <Link to="/shopping" className="more-card">
          <span className="more-card-icon">🛒</span>
          <span className="more-card-title">购物清单</span>
          <span className="more-card-hint">{shoppingHint ?? hintSkeleton}</span>
        </Link>

        <Link to="/wishlist" className="more-card">
          <span className="more-card-icon">🌟</span>
          <span className="more-card-title">心愿清单</span>
          <span className="more-card-hint">{wishHint ?? hintSkeleton}</span>
        </Link>

        <Link to="/dates" className="more-card">
          <span className="more-card-icon">💌</span>
          <span className="more-card-title">约会</span>
          <span className="more-card-hint">{dateHint ?? hintSkeleton}</span>
        </Link>

        <Link to="/fitness" className="more-card">
          <span className="more-card-icon">💪</span>
          <span className="more-card-title">健身</span>
          <span className="more-card-hint">{gymHint ?? hintSkeleton}</span>
        </Link>

        <Link to="/anniversary" className="more-card">
          <span className="more-card-icon">💝</span>
          <span className="more-card-title">纪念日</span>
        </Link>

        <Link to="/feedback" className="more-card">
          <span className="more-card-icon">📮</span>
          <span className="more-card-title">意见单</span>
          <span className="more-card-hint">{feedbackHint ?? hintSkeleton}</span>
        </Link>

        <Link to="/memories" className="more-card">
          <span className="more-card-icon">🎞️</span>
          <span className="more-card-title">回忆</span>
        </Link>

        <Link to="/question" className="more-card">
          <span className="more-card-icon">💬</span>
          <span className="more-card-title">每日一问</span>
        </Link>

        {COMING_SOON.map((feature) => (
          <div key={feature.title} className="more-card is-soon" aria-disabled="true">
            <span className="more-card-icon">{feature.icon}</span>
            <span className="more-card-title">{feature.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default More
