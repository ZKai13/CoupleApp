import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { today, todayStr } from '../lib/dates'
import { inviteCountdown } from '../lib/dateInvites'
import TopNav from '../components/TopNav'
import UserMenu from '../components/UserMenu'
import './More.css'

function More() {
  const { user, partner, partnerName } = useProfile()
  const [todoCount, setTodoCount] = useState(null)
  const [feedbackCount, setFeedbackCount] = useState(null)
  const [wishCount, setWishCount] = useState(null) // 想吃想看里还没做的
  const [herWishes, setHerWishes] = useState(null) // ta 还没实现的心愿有几个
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

  // ta 还没实现的心愿:提醒一下可以帮 ta 实现
  useEffect(() => {
    if (!partner) return
    supabase
      .from('wishes')
      .select('*', { count: 'exact', head: true })
      .eq('added_by', partner.id)
      .eq('is_done', false)
      .then(({ count }) => setHerWishes(count ?? 0))
  }, [partner])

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

  // 还在存的目标有几个(还没运行 savings.sql 时出错,就不显示小字)
  const [savingGoals, setSavingGoals] = useState(null)
  useEffect(() => {
    supabase
      .from('saving_goals')
      .select('*', { count: 'exact', head: true })
      .is('done_at', null)
      .then(({ count, error }) => setSavingGoals(error ? 0 : count))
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
  const savingsHint = savingGoals === null ? null : savingGoals === 0 ? undefined : `${savingGoals} 个在存`
  const wishesHint =
    herWishes === null ? (partner ? null : undefined) : herWishes === 0 ? undefined : `${partnerName ?? 'ta'} 有 ${herWishes} 个心愿`
  const wishHint =
    wishCount === null ? null : wishCount === 0 ? '都吃过看过了' : `${wishCount} 个还没去`
  const shoppingHint =
    todoCount === null ? null : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`
  const feedbackHint =
    feedbackCount === null ? null : feedbackCount === 0 ? '没有待处理的' : `${feedbackCount} 条待处理`

  // 分组列表:每组一个圆角块,一行一个功能。icon 是线条图标的形状(24×24 的 SVG 路径)。
  // "我们俩"那组的图标垫淡胭脂色,"生活"那组垫灰色(DESIGN.md:主色省着用)
  // hint 是右边的小字:undefined = 这一行没有小字,null = 数字还没拿回来(先放灰条)
  const groups = [
    {
      title: '我们俩',
      accent: true,
      items: [
        { to: '/calendar', icon: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01', title: '日历' },
        { to: '/dates', icon: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4', title: '约会', hint: dateHint },
        { to: '/map', icon: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', title: '恋爱地图', hint: mapHint },
        { to: '/anniversary', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z', title: '纪念日' },
        { to: '/memories', icon: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM21 15l-5-5-11 10M9 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', title: '回忆' },
        { to: '/moods', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01', title: '状态日历' },
        { to: '/question', icon: 'M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', title: '每日一问' },
        { to: '/letters', icon: 'M4 6h16v12H4zM4 6l8 7 8-7', title: '时光胶囊' },
        { to: '/recap', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2', title: '年度回顾', hint: `${new Date().getFullYear()}` },
        { to: '/quiz', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.5 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2-2.3 3.5M12 17h.01', title: '默契小测验' },
        { to: '/savings', icon: 'M5 9a7 6 0 0 1 13-1.5h1.5v4H18a7 6 0 0 1-3 3.5V18h-3v-2h-2v2H7v-3a6.5 6 0 0 1-2-6zM9 7.5h4M15.5 10h.01', title: '一起存钱', hint: savingsHint },
        { to: '/wishes', icon: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z', title: '心愿清单', hint: wishesHint },
      ],
    },
    {
      title: '生活',
      items: [
        { to: '/fitness', icon: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12', title: '健身', hint: gymHint },
        { to: '/food', icon: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5', title: '饮食' },
        { to: '/wishlist', icon: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5', title: '想吃想看', hint: wishHint },
        { to: '/shopping', icon: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2', title: '购物清单', hint: shoppingHint },
      ],
    },
    {
      items: [{ to: '/feedback', icon: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', title: '意见单', hint: feedbackHint }],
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
                <span className={`more-row-icon${group.accent ? ' is-accent' : ''}`} aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={item.icon} />
                  </svg>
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

      {/* 设置:我的头像、名字、通知开关、退出登录(以前在首页右上角的头像里) */}
      <section className="more-group">
        <h2 className="more-group-title">设置</h2>
        <div className="more-list">
          <UserMenu />
        </div>
      </section>
    </div>
  )
}

export default More
