import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { today, todayStr } from '../lib/dates'
import { inviteCountdown } from '../lib/dateInvites'
import TopNav from '../components/TopNav'
import './More.css'

function More() {
  const { user } = useProfile()
  const [todoCount, setTodoCount] = useState(null)
  const [feedbackCount, setFeedbackCount] = useState(null)
  const [wishCount, setWishCount] = useState(null)
  const [nextDate, setNextDate] = useState(undefined) // 下一个约会的时间;undefined = 还在查,null = 没有
  const [gymDays, setGymDays] = useState(null) // 我这个月练了几天
  const [wantPlaces, setWantPlaces] = useState(null) // 恋爱地图里还想去的有几个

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

  useEffect(() => {
    supabase
      .from('places')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'want')
      .then(({ count }) => setWantPlaces(count))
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

  const mapHint = wantPlaces === null ? null : wantPlaces === 0 ? '放上想去的地方' : `${wantPlaces} 个想去`
  const gymHint = gymDays === null ? null : gymDays === 0 ? '这个月还没练' : `这个月练了 ${gymDays} 天`
  const dateHint = nextDate === undefined ? null : nextDate ? `下次:${inviteCountdown(nextDate)}` : '还没有约会'
  const wishHint =
    wishCount === null ? null : wishCount === 0 ? '没有待实现的' : `${wishCount} 个待实现`
  const shoppingHint =
    todoCount === null ? null : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`
  const feedbackHint =
    feedbackCount === null ? null : feedbackCount === 0 ? '没有待处理的' : `${feedbackCount} 条待处理`

  // 分组列表:每组一个圆角块,一行一个功能。tint 是小图标的底色(半透明,深色模式也看得清)
  // hint 是右边的小字:undefined = 这一行没有小字,null = 数字还没拿回来(先放灰条)
  const groups = [
    {
      title: '我们俩',
      items: [
        { to: '/dates', icon: '💌', title: '约会', hint: dateHint, tint: 'rgba(255, 56, 92, 0.14)' },
        { to: '/map', icon: '🗺️', title: '恋爱地图', hint: mapHint, tint: 'rgba(20, 184, 166, 0.16)' },
        { to: '/anniversary', icon: '💝', title: '纪念日', tint: 'rgba(236, 72, 153, 0.14)' },
        { to: '/memories', icon: '🎞️', title: '回忆', tint: 'rgba(139, 92, 246, 0.14)' },
        { to: '/question', icon: '💬', title: '每日一问', tint: 'rgba(59, 130, 246, 0.14)' },
      ],
    },
    {
      title: '生活',
      items: [
        { to: '/fitness', icon: '💪', title: '健身', hint: gymHint, tint: 'rgba(34, 197, 94, 0.16)' },
        { to: '/wishlist', icon: '🌟', title: '心愿清单', hint: wishHint, tint: 'rgba(234, 179, 8, 0.18)' },
        { to: '/shopping', icon: '🛒', title: '购物清单', hint: shoppingHint, tint: 'rgba(249, 115, 22, 0.14)' },
      ],
    },
    {
      items: [{ to: '/feedback', icon: '📮', title: '意见单', hint: feedbackHint, tint: 'rgba(120, 120, 128, 0.16)' }],
    },
  ]

  return (
    <div className="more-page">
      <TopNav title="更多" />

      {groups.map((group, i) => (
        <section key={i} className="more-group">
          {group.title && <h2 className="more-group-title">{group.title}</h2>}
          <div className="more-list">
            {group.items.map((item) => (
              <Link key={item.to} to={item.to} className="more-row">
                <span className="more-row-icon" style={{ '--tint': item.tint }} aria-hidden="true">
                  {item.icon}
                </span>
                <span className="more-row-title">{item.title}</span>
                {item.hint !== undefined &&
                  (item.hint === null ? (
                    <span className="skeleton more-hint-skeleton" aria-hidden="true" />
                  ) : (
                    <span className="more-row-hint">{item.hint}</span>
                  ))}
                <svg className="more-row-chevron" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 1l6 6-6 6" />
                </svg>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export default More
