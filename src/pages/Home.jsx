import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysBetween, daysTogether, daysUntilNext, milestoneSoon, toDateStr, today, todayStr } from '../lib/dates'
import { builtinQuestion } from '../lib/questions'
import { useProfile } from '../lib/ProfileContext'
import { useSignedUrls } from '../lib/storage'
import { LEFT_USER_ID } from '../lib/config'
import { getMood } from '../lib/moods'
import { useMissYou } from '../lib/missYou'
import { dismissPushPrompt, shouldPromptPush, subscribe } from '../lib/push'
import Avatar from '../components/Avatar'
import { Doodle, Moon, RedThread } from '../components/Graphics'
import TopNav from '../components/TopNav'
import StatusCard from '../components/StatusCard'
import DateInvitePopup from '../components/DateInvitePopup'
import './Home.css'

// 分(整数)变成 "12.50" 这样给人看的元
function yuan(cents) {
  return (cents / 100).toFixed(2)
}

function Home() {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const [items, setItems] = useState(null) // null = 还在加载
  const [spentTab, setSpentTab] = useState('shared') // 卡片上现在看哪一边:shared = 我们的,mine = 我的
  const [spent, setSpent] = useState(null) // 这个月的账:{ shared: 我们的总额, mine: 我自己的总额 },单位是分
  const [onThisDay, setOnThisDay] = useState([]) // 往年的今天发生过的回忆
  // 那年今天的封面照片(私人存储桶,要领临时网址)
  const coverUrls = useSignedUrls('memories', onThisDay.flatMap((m) => m.photos.slice(0, 1)))
  const [dates, setDates] = useState([]) // 答应了、还没到的约会,放进情侣卡"接下来的日子"
  const [question, setQuestion] = useState(null) // 今日一问:{ text, answered: 今天答了的人 };null = 还在加载,false = 没拿到
  const [recentMoods, setRecentMoods] = useState(null) // 最近 5 天两个人的心情(心情日历小方块用);null = 还在加载
  const missYou = useMissYou(user.id) // 想你按钮:今天各点了几次
  const [hearts, setHearts] = useState([]) // 正在往上飘的小心心(每点一下多一颗,飘完就拿掉)
  const [pushPrompt, setPushPrompt] = useState(shouldPromptPush) // 首页要不要出现"开启通知"
  const [pushError, setPushError] = useState('')
  // 红线一天只"画"一次:今天第一次打开首页才播动画,之后直接显示整条
  const [drawThread] = useState(() => {
    try {
      return localStorage.getItem('threadDrawnOn') !== todayStr()
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('threadDrawnOn', todayStr())
    } catch {
      // 存不了也没关系,最多多播一次
    }
  }, [])

  // 点"开启":一定要在手指点按钮的这一刻问权限(iPhone 的规定)
  async function enablePush() {
    setPushError('')
    try {
      await subscribe()
      setPushPrompt(false)
    } catch (err) {
      setPushError(err.message)
    }
  }

  function closePushPrompt() {
    dismissPushPrompt()
    setPushPrompt(false)
  }

  // 点"想你":记一次,同时从按钮上飘出一颗心
  function sendMiss() {
    missYou.send()
    const id = Date.now() + Math.random()
    setHearts((list) => [...list, id])
  }

  // 拿下所有纪念日:其中 is_main 的是"在一起那天",其余的找出最近的一个
  useEffect(() => {
    function loadItems() {
      supabase
        .from('anniversaries')
        .select('id, title, date, is_main')
        .then(({ data }) => setItems(data ?? []))
    }

    loadItems()

    // 实时同步:对方加了或改了纪念日,首页的"下一个纪念日"马上跟着变
    const channel = supabase
      .channel('home_anniversaries')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'anniversaries' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 答应了的约会(今天以后的):和纪念日排在一起
  useEffect(() => {
    function loadDates() {
      supabase
        .from('date_invites')
        .select('id, title, starts_at')
        .eq('status', 'accepted')
        .gte('starts_at', today().toISOString())
        .then(({ data }) => setDates(data ?? []))
    }
    loadDates()

    const channel = supabase
      .channel('home_dates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'date_invites' }, loadDates)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 今日一问:题目 + 今天谁答了(只拿"谁",答案内容要进去才看)
  useEffect(() => {
    const day = todayStr()
    Promise.all([
      supabase.rpc('pick_daily_question', { d: day, fallback: builtinQuestion(day) }),
      supabase.rpc('answer_status', { since: day }),
    ]).then(([q, s]) => {
      // 没拿到题目要设成 false,不然骨架屏会一直转下去
      setQuestion(q.data ? { text: q.data.text, answered: (s.data ?? []).map((row) => row.user_id) } : false)
    })
  }, [])

  // 那年今天:列出往前 10 年"今天这个日期",一次问数据库这些天有没有回忆
  useEffect(() => {
    const now = new Date()
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const dates = Array.from({ length: 10 }, (_, i) => `${now.getFullYear() - 1 - i}-${md}`)

    supabase
      .from('memories')
      .select('id, title, happened_on, photos')
      .in('happened_on', dates)
      .order('happened_on', { ascending: false })
      .limit(3)
      .then(({ data }) => setOnThisDay(data ?? []))
  }, [])

  // 最近 5 天的心情:小方块里排成两行小表情
  useEffect(() => {
    const from = new Date()
    from.setDate(from.getDate() - 4)

    function loadMoods() {
      supabase
        .from('daily_status')
        .select('user_id, day, mood')
        .gte('day', toDateStr(from))
        .then(({ data }) => setRecentMoods(data ?? []))
    }
    loadMoods()

    // 实时同步:今天的状态一选,小方块马上跟着变
    const channel = supabase
      .channel('home_moods')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_status' }, loadMoods)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 拿这个月所有的账(私人账数据库只会给自己,所以"我的"不会混进对方的)
  useEffect(() => {
    const now = new Date()
    const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

    function loadSpent() {
      supabase
        .from('expenses')
        .select('amount_cents, is_private')
        .gte('spent_on', first)
        .then(({ data }) => {
          const sum = (list) => list.reduce((total, item) => total + item.amount_cents, 0)
          const rows = data ?? []
          setSpent({
            shared: sum(rows.filter((item) => !item.is_private)),
            mine: sum(rows.filter((item) => item.is_private)),
          })
        })
    }

    loadSpent()

    // 实时同步:记了新账,首页的数字马上跟着变
    const channel = supabase
      .channel('home_expenses')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, loadSpent)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const main = items?.find((item) => item.is_main)

  // 接下来的日子:其他纪念日 + "在一起第 100 天"这种里程碑,按"还有几天"排好
  const SOON = 7
  const soonMilestone = main && milestoneSoon(daysTogether(main.date), SOON)
  const upcoming = [
    ...(items ?? [])
      .filter((item) => !item.is_main)
      .map((item) => ({ key: item.id, title: item.title, left: daysUntilNext(item.date), to: '/anniversary' })),
    ...(soonMilestone
      ? [{ key: 'milestone', title: `在一起第 ${soonMilestone.target} 天`, left: soonMilestone.left, to: '/anniversary' }]
      : []),
    ...dates.map((d) => {
      const start = new Date(d.starts_at)
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate())
      return { key: d.id, title: d.title || '约会', left: daysBetween(today(), day), to: '/dates', isDate: true }
    }),
  ].sort((a, b) => a.left - b.left)
  // 7 天内的全部列出来(变红提醒);都还远的话只放最近的一个
  const soon = upcoming.filter((u) => u.left <= SOON)
  const events = soon.length > 0 ? soon : upcoming.slice(0, 1)

  // 心情小方块:最近 5 天,每人一行,顺序和"今天的状态"一样(LEFT_USER_ID 在上面)
  const moodDays = Array.from({ length: 5 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 4 + i)
    return toDateStr(d)
  })
  const moodPeople = [
    { id: user.id, name: displayName, avatarUrl: profile.avatar_url },
    partner && { id: partner.id, name: partnerName, avatarUrl: partner.avatar_url },
  ].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) moodPeople.reverse()

  return (
    <div className="home-page">
      <TopNav title="首页" showProfile />

      {/* 对方发来、还没回应的约会邀请:一进首页就跳出来 */}
      <DateInvitePopup />

      {/* 还没开通知:提示一下,按"开启"就开;按 ✕ 以后就不再出现(头像菜单里随时可以再开) */}
      {pushPrompt && (
        <section className="home-push">
          <span className="home-push-text">开启通知,{partnerName ?? '对方'} 想你的时候马上知道</span>
          <button className="home-push-on" onClick={enablePush}>
            开启
          </button>
          <button className="home-push-close" onClick={closePushPrompt} aria-label="不用了">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
          {pushError && <p className="home-push-error" role="alert">{pushError}</p>}
        </section>
      )}

      {/* 最上面:两个人的头像被一根红线连起来,下面是"在一起 N 天"的大数字和那天的日期,居中排,不放卡片 */}
      <section className="home-hero">
        <span className="home-couple" aria-label={partner ? `${displayName} & ${partnerName}` : displayName}>
          <Avatar url={profile.avatar_url} name={displayName} size={36} />
          {partner && (
            <>
              <RedThread draw={drawThread} />
              <Avatar url={partner.avatar_url} name={partnerName} size={36} />
            </>
          )}
        </span>
        <p className="home-together">在一起</p>
        <p className="home-days">
          {/* 还在加载:数字的位置先放一块灰;加载完了还是没有"在一起那天"才显示 – */}
          {items === null ? (
            // 里面放一个空格,灰块就和真数字一样高、站在同一条线上,换成数字时不会跳
            <span className="home-days-number skeleton home-days-skeleton" aria-hidden="true">&nbsp;</span>
          ) : (
            <span className="home-days-number">{main ? daysTogether(main.date).toLocaleString('en-US') : '–'}</span>
          )}
          <span className="home-days-unit">天</span>
        </p>
        {main && <p className="home-since">{main.date.replaceAll('-', '.')}</p>}
      </section>

      {/* 今天的状态:我和对方各选了什么 */}
      <StatusCard />

      {/* 想你:一整条大按钮,右边是今天自己点了几次;对方想你的次数写在下面 */}
      {partner && (
        <section className="home-miss-row">
          <button className="home-miss" onClick={sendMiss}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
            </svg>
            想你
            {/* 每颗心各自飘一次,飘完(animationend)就从列表拿掉 */}
            {hearts.map((id) => (
              <span
                key={id}
                className="home-miss-heart"
                aria-hidden="true"
                onAnimationEnd={() => setHearts((list) => list.filter((h) => h !== id))}
              >
                ♥
              </span>
            ))}
          </button>
          <p className="home-miss-mine">
            <span className="home-miss-mine-number">{missYou.mine}</span>
            今天
          </p>
          {missYou.theirs > 0 && (
            <p className="home-miss-theirs">
              {partnerName} 今天想了你 {missYou.theirs} 次
            </p>
          )}
        </section>
      )}

      {/* 接下来的日子:纪念日、"在一起第 N 天"、答应了的约会(7 天内的变成胭脂色) */}
      <section className="home-card">
        <h2 className="home-card-title">接下来</h2>
        {items === null ? (
          <span className="skeleton home-event-skeleton" aria-hidden="true" />
        ) : events.length > 0 ? (
          // 一行一个链接:纪念日去纪念日页,约会去约会页
          events.map((e) => (
            <Link key={e.key} to={e.to} className={`home-event${e.left <= SOON ? ' is-soon' : ''}`}>
              <span className="home-event-title">{e.title}</span>
              <span className="home-event-left">
                {/* 就是今天:旁边画一个手绘小闪光 */}
                {e.left === 0 ? (
                  <>
                    <Doodle kind="sparkle" size={16} />
                    就是今天
                  </>
                ) : (
                  `${e.left} 天`
                )}
              </span>
            </Link>
          ))
        ) : (
          <Link to="/anniversary" className="home-event">
            <span className="home-event-title home-muted">加一个纪念日</span>
          </Link>
        )}
      </section>

      {/* 今日一问:一眼看到题目,下面一句说现在轮到谁。还在加载时标题照常显示,题目和提示先用灰块占位 */}
      {question === null && (
        <section className="home-card" aria-hidden="true">
          <h2 className="home-card-title">今日一问</h2>
          <span className="skeleton home-question-skeleton" />
          <span className="skeleton home-hint-skeleton" />
        </section>
      )}
      {question && (
        <Link to="/question" className="home-card home-question">
          <h2 className="home-card-title">今日一问</h2>
          <p className="home-next-title">{question.text}</p>
          <p className="home-question-hint">
            {question.answered.includes(user.id)
              ? question.answered.length > 1
                ? '都答好了,去看看 ♥'
                : `等 ${partnerName ?? '对方'} 回答`
              : question.answered.length > 0
                ? `${partnerName ?? '对方'} 答好了,等你`
                : '去回答'}
          </p>
        </Link>
      )}

      {/* 那年今天:往年今天有回忆才出现,点一下直接打开那条 */}
      {onThisDay.length > 0 && (
        <section className="home-card">
          <h2 className="home-card-title">那年今天</h2>
          {onThisDay.map((m) => (
            <Link key={m.id} to={`/memories?open=${m.id}`} className="home-memory">
              {m.photos.length > 0 && (
                // 拍立得:白边 + 纸胶带(Graphics.css 的 gfx-polaroid)
                <span className="gfx-polaroid home-memory-cover">
                  <img src={coverUrls[m.photos[0]]} alt="" loading="lazy" />
                </span>
              )}
              <span className="home-memory-text">
                <span className="home-next-title">{m.title}</span>
                <span className="home-muted">
                  {new Date().getFullYear() - Number(m.happened_on.slice(0, 4))} 年前
                </span>
              </span>
            </Link>
          ))}
        </section>
      )}

      {/* 看看就好的:两个小方块并排 */}
      <div className="home-tiles">
        {/* 本月花了:点数字去记账页,下面切换"我们的 / 我的" */}
        <section className="home-tile">
          <h2 className="home-tile-title">本月花了</h2>
          <Link to="/expenses" className="home-spent-link">
            {spent ? (
              <p className="home-spent">RM{yuan(spent[spentTab])}</p>
            ) : (
              <p className="home-spent skeleton home-spent-skeleton" aria-hidden="true">&nbsp;</p>
            )}
          </Link>
          <div className="home-toggle" role="tablist">
            {[
              { value: 'shared', label: '我们的' },
              { value: 'mine', label: '我的' },
            ].map((t) => (
              <button
                key={t.value}
                role="tab"
                aria-selected={spentTab === t.value}
                className={`home-toggle-item${spentTab === t.value ? ' is-on' : ''}`}
                onClick={() => setSpentTab(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </section>

        {/* 心情日历:最近 5 天的小表情,点进去看整个月 */}
        <Link to="/moods" className="home-tile">
          <h2 className="home-tile-title">心情日历</h2>
          <span className="home-mood-rows">
            {/* 最上面一排是日期(几号),前面空出头像的宽度,和下面的表情一列一列对齐;今天是红色 */}
            <span className="home-mood-row">
              <span className="home-mood-spacer" />
              <span className="home-mood-days">
                {moodDays.map((day, i) => (
                  <span key={day} className={`home-mood home-mood-date${i === moodDays.length - 1 ? ' is-today' : ''}`}>
                    {Number(day.slice(8))}
                  </span>
                ))}
              </span>
            </span>
            {/* 每人一行:最前面是小头像,看得出是谁的;没选的那天是一个淡淡的小圆点 */}
            {moodPeople.map((p) => (
              <span key={p.id} className="home-mood-row">
                <Avatar url={p.avatarUrl} name={p.name} size={18} />
                <span className="home-mood-days">
                  {moodDays.map((day) => {
                    // 还在加载:每格先放一个灰色小圆
                    if (recentMoods === null) {
                      return (
                        <span key={day} className="home-mood">
                          <span className="skeleton home-mood-skeleton" aria-hidden="true" />
                        </span>
                      )
                    }
                    const mood = getMood(recentMoods.find((row) => row.day === day && row.user_id === p.id)?.mood)
                    return (
                      <span key={day} className="home-mood">
                        {mood ? <Moon phase={mood.phase} size={18} /> : <span className="home-mood-dot" />}
                      </span>
                    )
                  })}
                </span>
              </span>
            ))}
          </span>
        </Link>
      </div>
    </div>
  )
}

export default Home
