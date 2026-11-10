import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { today, todayStr } from '../lib/dates'
import { inviteCountdown } from '../lib/dateInvites'
import { FEEDBACK_LINK, MORE_GROUPS } from '../lib/moreLinks'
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
  // 每一行右边的小字(按网址对应);没有的就不显示
  const hints = {
    '/dates': dateHint,
    '/map': mapHint,
    '/wishes': wishesHint,
    '/fitness': gymHint,
    '/savings': savingsHint,
    '/wishlist': wishHint,
    '/shopping': shoppingHint,
  }
  const groups = [
    ...MORE_GROUPS.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, hint: hints[i.to] })) })),
    { items: [{ ...FEEDBACK_LINK, hint: feedbackHint }] },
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
