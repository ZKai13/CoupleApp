import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptic'
import { num } from '../lib/format'
import { celebration, recentMilestone, daysBetween, daysTogether, daysUntilNext, milestoneSoon, parseDate, today, todayStr } from '../lib/dates'
import { FLOWS } from '../lib/periods'
import { builtinQuestion } from '../lib/questions'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { usePhotos } from '../lib/storage'
import { useMissYou } from '../lib/missYou'
import { useCachedState } from '../lib/cache'
import { handoffPhoto } from '../lib/photoHandoff'
import { dueRecurring } from '../lib/recurring'
import { dismissPushPrompt, shouldPromptPush, subscribe } from '../lib/push'
import { MORE_GROUPS } from '../lib/moreLinks'
import { DEFAULT_HOME, HOME_MAX, QUICK_ACTIONS, QUICK_CHOICES, useShortcuts } from '../lib/shortcuts'
import { useLongPress } from '../lib/longPress'
import ShortcutEditor from '../components/ShortcutEditor'
import Avatar from '../components/Avatar'
import { Doodle, Icon, Knot, RedThread, Seal, WavyDivider } from '../components/Graphics'
// TopNav 的样式(面板共用的 UserMenu.css)首页也要用到
import '../components/TopNav.css'
import '../components/UserMenu.css'
import StatusCard from '../components/StatusCard'
import DateInvitePopup from '../components/DateInvitePopup'
import LetterNotice from '../components/LetterNotice'
import DateMemoryCard from '../components/DateMemoryCard'
import TodayFeed from '../components/TodayFeed'
import WeekRecap from '../components/WeekRecap'
import MeetCountdown from '../components/MeetCountdown'
import { SurpriseGate } from '../components/Surprise'
import './Home.css'

// 这些只在今天有效(过了午夜不拿昨天存的)
const DAILY = { daily: true }

function Home() {
  const { user, profile, partner, displayName, partnerName, partnerOnline, profilesLoaded } = useProfile()
  const [items, setItems] = useCachedState('home:items', null) // null = 还在加载
  const [onThisDay, setOnThisDay] = useCachedState('home:onThisDay', [], DAILY) // 往年的今天发生过的回忆
  // 那年今天的封面照片(私人存储桶,要领临时网址)
  const { thumb: coverUrls } = usePhotos('memories', onThisDay.flatMap((m) => m.photos.slice(0, 1)))
  const [dates, setDates] = useCachedState('home:dates', []) // 答应了、还没到的约会,放进情侣卡"接下来的日子"
  const [question, setQuestion] = useCachedState('home:question', null, DAILY) // 今日一问:{ text, answered: 今天答了的人 };null = 还在加载,false = 没拿到
  const missYou = useMissYou(user.id) // 想你按钮:今天各点了几次
  const [hearts, setHearts] = useState([]) // 正在飞的小心心(每点一下多一颗,飞到右边的次数上就拿掉)
  const missButtonRef = useRef(null)
  const missCountRef = useRef(null)
  const [partnerPeriod, setPartnerPeriod] = useCachedState('home:partnerPeriod', null, DAILY) // 对方今天勾了让我知道的经期:{ start_on, flow, symptoms };没有就 null
  const [food, setFood] = useCachedState('home:food', null, DAILY) // 饮食小卡片:{ kcal: 今天吃了多少, goal: 目标 kcal 或 null };null = 还没拿到/还没建表就不显示
  const foodInputRef = useRef(null)
  // 快捷入口那一排放哪几个:自己选(长按其中一个,或按最后的小按钮),存在 lib/shortcuts.js
  const [quickIds, saveQuick] = useShortcuts('home', user.id)
  const [editingQuick, setEditingQuick] = useState(false)
  const holdQuick = useLongPress(() => setEditingQuick(true))
  const navigate = useNavigate()
  const [pendingCount, setPendingCount] = useCachedState('home:pending', 0) // 快捷指令送进来、还没确认的账有几笔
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

  // 点"想你":记一次,同时从按钮上飞出一颗心,飞到右边的次数上
  function sendMiss() {
    haptic()
    missYou.send()
    const id = Date.now() + Math.random()
    setHearts((list) => [...list, id])
  }

  // 一颗心出现时开始飞:先往上冒,再划一道弧线落到次数上;落地那一刻次数才 +1、弹一下
  function flyHeart(el, id) {
    if (el.dataset.started) return
    el.dataset.started = '1'
    function land() {
      setHearts((list) => list.filter((h) => h !== id))
      // 次数"弹"一下:直接让同一个数字动,不要把数字整个换掉
      // (以前用 key 换掉数字,连点时新的心刚好在换的那一刻起飞,量不到位置,整个 app 崩溃黑屏)
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        missCountRef.current?.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', color: 'var(--primary)', offset: 0.4 }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        )
      }
    }
    // 开了"减少动态效果":不飞,原地淡出就算到了
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease' }).onfinish = land
      return
    }
    // 按钮或次数刚好不在画面上(比如正在换页):不飞了,直接算到了
    if (!missButtonRef.current || !missCountRef.current) {
      land()
      return
    }
    const btn = missButtonRef.current.getBoundingClientRect()
    const num = missCountRef.current.getBoundingClientRect()
    const heart = el.getBoundingClientRect()
    const dx = num.left + num.width / 2 - (heart.left + heart.width / 2)
    const dy = num.top + num.height / 2 - (heart.top + heart.height / 2)
    const lift = -Math.max(56, btn.height) // 弧线最高点:先往上冒这么多
    el.animate(
      [
        { transform: 'translate(-50%, 0) scale(0.8)' },
        { transform: `translate(-50%, 0) translate(${dx * 0.45}px, ${lift}px) scale(1.2)`, offset: 0.45 },
        { transform: `translate(-50%, 0) translate(${dx}px, ${dy}px) scale(0.5)` },
      ],
      // 在屏幕上移动:ease-in-out
      { duration: 650, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' },
    ).onfinish = land
  }

  // 画面上的次数 = 真的次数 - 还在半路上的心(心飞到了才算进去)
  const shownMine = Math.max(0, missYou.mine - hearts.length)

  // 待确认的账有几笔(只数自己的,数据库的 RLS 挡住了对方的;还没运行 quick_expense.sql 时当作 0)
  useEffect(() => {
    // 加上到期、这个月还没记的固定支出(还没运行 recurring_expenses.sql 时当作 0)
    function loadPending() {
      Promise.all([
        supabase.from('pending_expenses').select('*', { count: 'exact', head: true }),
        supabase.from('recurring_expenses').select('day_of_month, done_month'),
      ]).then(([p, r]) => setPendingCount((p.count ?? 0) + dueRecurring(r.data).length))
    }
    loadPending()

    // 实时同步:快捷指令一送进来、在记账页确认完,这里的数字马上跟着变
    const channel = supabase
      .channel('home_pending')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pending_expenses' }, loadPending)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recurring_expenses' }, loadPending)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  // 饮食小卡片:今天我吃了多少 kcal + 我的目标
  useEffect(() => {
    function loadFood() {
      const midnight = new Date()
      midnight.setHours(0, 0, 0, 0)
      Promise.all([
        supabase.from('meals').select('kcal').eq('user_id', user.id).gte('eaten_at', midnight.toISOString()),
        supabase.from('nutrition_goals').select('kcal').eq('user_id', user.id).maybeSingle(),
      ]).then(([m, g]) => {
        if (m.error) return setFood(null) // 还没运行 meals.sql:整张卡片先不出现
        const kcal = (m.data ?? []).reduce((sum, row) => sum + Number(row.kcal), 0)
        setFood({ kcal: Math.round(kcal), goal: g.data?.kcal ?? null })
      })
    }
    loadFood()
    const channel = supabase
      .channel('home_food')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meals' }, loadFood)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nutrition_goals' }, loadFood)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [user.id])

  // 对方的经期:只有对方今天记了、而且勾了"让 ta 知道"才拿得到(数据库函数把关,见 supabase/periods.sql)。
  // 还没跑 periods.sql 时会出错,当作没有就好
  useEffect(() => {
    supabase.rpc('partner_period_today').then(({ data }) => setPartnerPeriod(data?.[0] ?? null))
  }, [])

  // 拍一餐:选好照片 → 交给饮食页 → 跳过去,直接到"补一句话"那一步
  function pickMealPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // 清空,下次选同一张也会触发
    if (!file) return
    handoffPhoto(file)
    navigate('/food')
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

  const main = items?.find((item) => item.is_main)

  // 红线两端的两个人:位置固定,LEFT_USER_ID(lib/config.js)那个人永远在左边,两个人的手机上看都一样
  // 两个人的资料还没回来:先放两个灰色圆圈(不然会先显示邮箱开头,再突然多出对方)
  const couple = !profilesLoaded
    ? [{ id: 'loading-a', name: '' }, { id: 'loading-b', name: '' }]
    : [
        { id: user.id, name: displayName, avatarUrl: profile.avatar_url },
        partner && { id: partner.id, name: partnerName, avatarUrl: partner.avatar_url },
      ].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) couple.reverse()
  // 头像;对方现在开着 app 的话,右下角一个小绿点
  const couplePerson = (i) => (
    <span className="home-person">
      {profilesLoaded ? (
        <Avatar url={couple[i].avatarUrl} name={couple[i].name} size={36} />
      ) : (
        <span className="skeleton home-avatar-skeleton" aria-hidden="true" />
      )}
      {couple[i].id === partner?.id && partnerOnline && <span className="home-online" role="img" aria-label={`${partnerName} 在线`} />}
    </span>
  )

  // 今天是大日子(周年、第 100 天…):天数旁边盖一个印章。
  // 今天第一次打开首页时,数字从 0 跳到真的天数,跳完印章"啪"地盖下去(一年才几次,可以隆重一点)
  const celebrate = main ? celebration(main.date) : null
  const daysRef = useRef(null)
  // 有惊喜开着的时候先不盖章,等惊喜关掉才开始(数字跳 + 盖章)
  const [surpriseOpen, setSurpriseOpen] = useState(false)
  // 印章今天播过没(单独记,不跟红线一起:看完惊喜去看回顾,回到首页时还没播过)
  const [stampFresh] = useState(() => {
    try {
      return localStorage.getItem('stampedOn') !== todayStr()
    } catch {
      return false
    }
  })
  const celebrateNow = Boolean(celebrate && stampFresh && !surpriseOpen)
  // 真的播完(数字跳 0.9 秒 + 盖章 0.3 秒)才记"今天播过了";中途离开首页(例如看完惊喜马上去看回顾)就不算
  useEffect(() => {
    if (!celebrateNow) return
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('stampedOn', todayStr())
      } catch {
        // 存不了:下次打开再播一次也没关系
      }
    }, 1300)
    return () => clearTimeout(timer)
  }, [celebrateNow])
  // 第 100 / 200 / 365… 天起的一个星期:首页放"我们的前 N 天"回顾的入口
  const milestone = main ? recentMilestone(main.date) : null
  // 看完惊喜:如果今天是第 N 天,接着去看前 N 天的回顾(回到首页时印章才盖下去)
  const afterSurprise = () => {
    if (milestone && celebrate?.unit === '天') navigate(`/recap?days=${milestone}`)
  }
  const totalDays = main ? daysTogether(main.date) : 0
  // 画面上"应该"是哪个数字(最新的一次)。动画停下来时用它补回去,不能用动画开始时的旧数字:
  // 先显示存着的旧天数、网络回来换成新的那一刻,旧动画的收尾会把旧数字盖回去
  const daysText = useRef('')
  useLayoutEffect(() => {
    daysText.current = main ? num(totalDays) : '–'
  })
  useEffect(() => {
    const el = daysRef.current
    if (!celebrateNow || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // 直接改数字的文字,不经过 React(一秒 60 次重画整个首页太浪费)
    const format = num
    const start = performance.now()
    const DURATION = 900
    let frame
    function step(now) {
      const t = Math.min(1, (now - start) / DURATION)
      const eased = 1 - (1 - t) ** 4 // 一开始跳很快,快到的时候慢下来(ease-out)
      el.textContent = format(Math.round(totalDays * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      el.textContent = daysText.current
    }
  }, [celebrateNow, totalDays])

  // 年度回顾的入口:12 月看今年的,1 月上半个月还可以看去年的
  const now = new Date()
  const recapYear = now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 && now.getDate() <= 15 ? now.getFullYear() - 1 : null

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
  // 首页只放最近的一个,写成天数下面的一行小字(7 天内变成胭脂色)
  const next = upcoming[0]


  // 早上、下午先看今日一问;晚上 5 点以后先看今天发生了什么
  const evening = new Date().getHours() >= 17
  const questionCard = (
    <>
      {/* 今日一问:一眼看到题目,下面一句说现在轮到谁。还在加载时标题照常显示,题目和提示先用灰块占位 */}
      {question === null && (
        <section className="home-card" aria-hidden="true">
          <h2 className="home-card-title">
            <Knot width={26} />
            今日一问
          </h2>
          <span className="skeleton home-question-skeleton" />
          <span className="skeleton home-hint-skeleton" />
        </section>
      )}
      {/* 两个人都答完了就收起来,首页不用再提醒 */}
      {question && question.answered.length < 2 && (
        <Link to="/question" className="home-card home-question">
          <h2 className="home-card-title">
            <Knot width={26} />
            今日一问
          </h2>
          <p className="home-next-title">{question.text}</p>
          <p className="home-question-hint">
            {question.answered.includes(user.id)
              ? `等 ${partnerName ?? '对方'} 回答`
              : question.answered.length > 0
                ? `${partnerName ?? '对方'} 答好了,等你`
                : '去回答'}
          </p>
        </Link>
      )}
    </>
  )

  return (
    <div className="home-page">
      {/* 首页不放大标题,最上面直接是两个人(标题只给读屏软件读) */}
      <h1 className="home-sr-title">首页</h1>

      {/* 今天有对方准备的惊喜:先全屏跳出来 */}
      <SurpriseGate onOpenChange={setSurpriseOpen} onDone={afterSurprise} />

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

      {/* 最上面:两个人的头像被一根红线连起来。平常只占两行(天数 + 下一个日子);
          第 100 天、周年这种大日子才变回大数字 + 印章 */}
      <section className={`home-hero${celebrate ? '' : ' is-compact'}`}>
        <span className="home-couple" aria-label={couple.map((p) => p.name).join(' & ')}>
          {couplePerson(0)}
          {couple[1] && (
            <>
              <RedThread draw={drawThread} />
              {couplePerson(1)}
            </>
          )}
        </span>
        {celebrate && <p className="home-together">在一起</p>}
        <div className="home-days-row">
          <p className="home-days">
            {!celebrate && <span className="home-together">在一起</span>}
            {/* 还在加载:数字的位置先放一块灰;加载完了还是没有"在一起那天"才显示 – */}
            {items === null ? (
              // 里面放一个空格,灰块就和真数字一样高、站在同一条线上,换成数字时不会跳
              <span className="home-days-number skeleton home-days-skeleton" aria-hidden="true">&nbsp;</span>
            ) : (
              <span className="home-days-wrap">
                <span ref={daysRef} className="home-days-number">
                  {main ? num(daysTogether(main.date)) : '–'}
                </span>
                {/* 数字底下手画的一笔、右上角一颗小星星 */}
                <Doodle kind="underline" size={celebrate ? 120 : 56} className="home-days-underline" />
                <Doodle kind="sparkle" size={celebrate ? 20 : 13} className="home-days-sparkle" />
              </span>
            )}
            <span className="home-days-unit">天</span>
          </p>
          {/* 接下来最近的一个日子(纪念日 / 里程碑 / 约会);点一下去那一页 */}
          {next && !celebrate && (
            <Link to={next.to} className={`home-next${next.left <= SOON ? ' is-soon' : ''}`}>
              {next.left === 0 ? <Doodle kind="sparkle" size={14} /> : <Doodle kind="heart" size={13} />}
              {/* 名字太长:名字用"…"截掉,天数一定看得到 */}
              <span className="home-next-name">{next.title}</span>
              <span className="home-next-left">· {next.left === 0 ? '就是今天' : `${next.left} 天`}</span>
            </Link>
          )}
        </div>
        {/* 周末(或放假)不见面:还有几天见面 */}
        <MeetCountdown />
        {celebrate && main && <p className="home-since">{main.date.replaceAll('-', '.')}</p>}
        {celebrate && (
          <Seal
            number={celebrate.number}
            unit={celebrate.unit}
            size={68}
            stamp={celebrateNow}
            className="home-celebrate-seal"
          />
        )}
        {next && celebrate && (
          <Link to={next.to} className={`home-next${next.left <= SOON ? ' is-soon' : ''}`}>
            {next.title} · {next.left === 0 ? '就是今天' : `${next.left} 天`}
          </Link>
        )}
      </section>

      {/* 还有账待确认:点一下直接去记账页确认最新那一笔;都确认完就不出现 */}
      {pendingCount > 0 && (
        <Link to="/expenses?inbox=1" className="home-pending">
          <Icon name="wallet" size={20} />
          <span className="home-pending-text">还有 {pendingCount} 笔账待确认</span>
          <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 1l6 6-6 6" />
          </svg>
        </Link>
      )}

      {/* 时光胶囊:有信到了日子就出现 */}
      <LetterNotice />
      {/* 约会过后:放照片、写一句话,记成回忆 */}
      <DateMemoryCard />

      {/* 今天的状态:我和对方各选了什么 */}
      <StatusCard />

      {/* 对方经期中,而且今天选了让我知道:一张小卡片,提醒多照顾 ta */}
      {partnerPeriod && (
        <section className="home-period">
          <span className="home-period-icon">
            <Icon name="drop" size={18} />
          </span>
          <span className="home-period-text">
            <span className="home-period-title">
              {partnerName} 经期第 {daysBetween(parseDate(partnerPeriod.start_on), today()) + 1} 天
            </span>
            {(partnerPeriod.symptoms.length > 0 || partnerPeriod.flow) && (
              <span className="home-period-sub">
                {partnerPeriod.symptoms.length > 0
                  ? partnerPeriod.symptoms.join(' · ')
                  : `量${FLOWS.find((f) => f.value === partnerPeriod.flow)?.label ?? ''}`}
              </span>
            )}
          </span>
        </section>
      )}

      {/* 两个人的资料还没回来:想你那一排先放一样大的灰块,回来时下面的东西不会被往下推 */}
      {!profilesLoaded && (
        <section className="home-miss-row" aria-hidden="true">
          <span className="skeleton home-miss-skeleton" />
          <span className="skeleton home-miss-count-skeleton" />
        </section>
      )}

      {/* 想你:一整条大按钮,右边是今天自己点了几次;对方想你的次数写在下面 */}
      {partner && (
        <>
        <section className="home-miss-row">
          <button ref={missButtonRef} className="home-miss" onClick={sendMiss}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
            </svg>
            想你
            {/* 每颗心各自飞一次,飞到次数上就从列表拿掉 */}
            {hearts.map((id) => (
              <span key={id} ref={(el) => el && flyHeart(el, id)} className="home-miss-heart" aria-hidden="true">
                {/* 胭脂色的心 + 一圈纸色的边:在胭脂色按钮上、米白色纸上都看得清楚 */}
                <svg width="30" height="30" viewBox="0 0 24 24">
                  <path
                    d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"
                    fill="var(--primary)"
                    stroke="var(--canvas)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            ))}
          </button>
          {/* 今天点了几次:数字写在一颗手绘的心里面 */}
          <p className="home-miss-mine">
            <Doodle kind="heart" size={64} className="home-miss-heart-outline" />
            {/* 数字越长字越小:三位数、四位数也在心里面 */}
            <span
              ref={missCountRef}
              className={`home-miss-mine-number${shownMine >= 1000 ? ' is-4' : shownMine >= 100 ? ' is-3' : ''}`}
            >
              {shownMine}
            </span>
            <span className="home-miss-mine-label">今天</span>
          </p>
          {missYou.theirs > 0 && (
            <p className="home-miss-theirs">
              {partnerName} 今天想了你 {missYou.theirs} 次
            </p>
          )}
        </section>
        </>
      )}

      {/* 快捷入口:一排小药丸,左右滑;动作直接打开那一页的"新增",页面就是去那一页。长按或按最后的小按钮可以自己排 */}
      <nav className="home-quick" aria-label="快捷入口">
        {quickIds.map((id) => {
          const item = QUICK_CHOICES.find((c) => c.id === id)
          if (!item || (id === 'note' && !partner)) return null
          const icon = (
            <svg className="gfx-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={item.icon} />
            </svg>
          )
          return item.to ? (
            <Link key={id} to={item.to} className="home-quick-pill" {...holdQuick}>
              {icon}
              {item.title}
            </Link>
          ) : (
            <button key={id} type="button" className="home-quick-pill" onClick={() => foodInputRef.current?.click()} {...holdQuick}>
              {icon}
              {item.title}
            </button>
          )
        })}
        <button type="button" className="home-quick-edit" onClick={() => setEditingQuick(true)} aria-label="排快捷入口">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />
          </svg>
        </button>
        <input ref={foodInputRef} type="file" accept="image/*" hidden onChange={pickMealPhoto} />
      </nav>
      {editingQuick && (
        <ShortcutEditor
          title="快捷入口"
          groups={[
            { title: '直接记', items: QUICK_ACTIONS },
            ...MORE_GROUPS.map((g) => ({ title: g.title, items: g.items.map((i) => ({ ...i, id: i.to })) })),
          ]}
          value={quickIds}
          max={HOME_MAX}
          defaults={DEFAULT_HOME}
          onSave={saveQuick}
          onClose={() => setEditingQuick(false)}
        />
      )}

      <WavyDivider className="home-wavy" />

      {/* 星期天傍晚到星期一:这一周的小结 */}
      <WeekRecap />

      {/* 晚上(5 点以后):先看今天发生了什么,今日一问放后面 */}
      {evening && <TodayFeed />}

      {/* 饮食:一行小字 + 细细的进度条(点了去饮食页)。今天还没记就先不出现 */}
      {food && food.kcal > 0 && (
        <section className="home-food home-later">
          <Link to="/food" className="home-food-info">
            <span className="home-food-text">
              吃了 <span className="home-food-num">{num(food.kcal)}</span>
              {food.goal ? ` / ${num(food.goal)}` : ''} kcal
            </span>
            {food.goal && (
              <span className="home-food-track">
                <span
                  className={`home-food-fill${food.kcal > food.goal ? ' is-over' : ''}`}
                  style={{ width: `${Math.min(100, (food.kcal / food.goal) * 100)}%` }}
                />
              </span>
            )}
          </Link>
        </section>
      )}

      {questionCard}

      {/* 第 N 天起的一个星期:前 N 天的回顾 */}
      {milestone && (
        <Link to={`/recap?days=${milestone}`} className="home-card home-recap">
          <h2 className="home-card-title">
            <Knot width={26} />
            我们的前 {milestone} 天
          </h2>
          <p className="home-next-title">一起回头看看</p>
        </Link>
      )}

      {/* 年度回顾:12 月和 1 月上半个月才出现 */}
      {recapYear && (
        <Link to={`/recap?year=${recapYear}`} className="home-card home-recap">
          <h2 className="home-card-title">
            <Knot width={26} />
            {recapYear} 年度回顾
          </h2>
          <p className="home-next-title">这一年的我们</p>
        </Link>
      )}

      {/* 今天发生了什么:两个人今天做了什么,排成一条时间线(晚上排到最前面,早上放这里) */}
      {!evening && <TodayFeed />}

      {/* 那年今天:往年今天有回忆才出现,点一下直接打开那条 */}
      {onThisDay.length > 0 && (
        <section className="home-card home-later">
          <h2 className="home-card-title">
            <Knot width={26} />
            那年今天
          </h2>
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
    </div>
  )
}

export default Home
