import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { buildSlides, mostCommon } from '../lib/recap'
import { getCategory } from '../lib/categories'
import { statusLabel } from '../lib/moods'
import { daysBetween, parseDate, todayStr } from '../lib/dates'
import TopNav from '../components/TopNav'
import { Knot, RedThread } from '../components/Graphics'
import './Recap.css'

// 数一下有几行(表还没建、出错都当 0)
async function count(query) {
  const { count, error } = await query
  return error ? 0 : (count ?? 0)
}

// 拿全部的行:Supabase 一次最多给 1000 行,超过就一页一页拿
async function fetchAll(build) {
  const rows = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await build().range(from, from + 999)
    if (error) return rows
    rows.push(...data)
    if (data.length < 1000) break
  }
  return rows
}

// "2026-08-19" 加几天
function addDays(day, n) {
  const d = parseDate(day)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 看一整年:start = 那年 1 月 1 日;看前 N 天:start = 在一起那天,end = 第 N+1 天(不含)
async function loadYear(year, me, them, range = null) {
  const start = range?.start ?? `${year}-01-01`
  const end = range?.end ?? `${year + 1}-01-01`
  const startTs = `${start}T00:00:00+08:00`
  const endTs = `${end}T00:00:00+08:00`
  const head = (table) => supabase.from(table).select('*', { count: 'exact', head: true })
  const isCurrentYear = year === new Date().getFullYear()
  // 前 N 天:对方在第 N 天给我准备的惊喜里,有没有写长信(数据库到那天才给看;只拿给我的)
  const lastDay = range ? addDays(range.end, -1) : null
  const letter = range
    ? await supabase
        .from('surprises')
        .select('letter, from_user')
        .eq('to_user', me)
        .eq('show_on', lastDay)
        .not('letter', 'is', null)
        .limit(1)
        .then(({ data, error }) => (error ? null : (data?.[0] ?? null)))
    : null
  // 前 N 天:第一张小纸条
  const firstNote = range
    ? await supabase
        .from('notes')
        .select('content, added_by, created_at')
        .gte('created_at', startTs)
        .lt('created_at', endTs)
        .order('created_at', { ascending: true })
        .limit(1)
        .then(({ data }) => data?.[0] ?? null)
    : null

  const [main, missMine, missTheirs, notes, expenses, dates, memories, places, photos, answersMine, answersTheirs, gymMine, gymTheirs, statuses, deposits, goalsDone] =
    await Promise.all([
      supabase.from('anniversaries').select('date').eq('is_main', true).maybeSingle(),
      count(head('miss_you').eq('from_user', me).gte('created_at', startTs).lt('created_at', endTs)),
      them ? count(head('miss_you').eq('from_user', them).gte('created_at', startTs).lt('created_at', endTs)) : 0,
      count(head('notes').gte('created_at', startTs).lt('created_at', endTs)),
      fetchAll(() => supabase.from('expenses').select('amount_cents, category').eq('is_private', false).gte('spent_on', start).lt('spent_on', end)),
      count(head('date_invites').eq('status', 'accepted').gte('starts_at', startTs).lt('starts_at', endTs)),
      count(head('memories').gte('happened_on', start).lt('happened_on', end)),
      count(head('places').eq('status', 'been').gte('created_at', startTs).lt('created_at', endTs)),
      count(head('daily_photos').gte('day', start).lt('day', end)),
      count(head('daily_answers').eq('user_id', me).gte('day', start).lt('day', end)),
      them ? count(head('daily_answers').eq('user_id', them).gte('day', start).lt('day', end)) : 0,
      count(head('workouts').eq('user_id', me).gte('day', start).lt('day', end)),
      them ? count(head('workouts').eq('user_id', them).gte('day', start).lt('day', end)) : 0,
      fetchAll(() => supabase.from('daily_status').select('user_id, mood').gte('day', start).lt('day', end)),
      fetchAll(() => supabase.from('saving_deposits').select('amount_cents').gte('created_at', startTs).lt('created_at', endTs)),
      count(head('saving_goals').gte('done_at', startTs).lt('done_at', endTs)),
    ])

  // 在一起几天:到今天(今年)或到那年最后一天
  let daysTogether = 0
  if (main.data?.date) {
    const until = isCurrentYear ? parseDate(todayStr()) : parseDate(`${year}-12-31`)
    const startDay = parseDate(main.data.date)
    if (startDay <= until) daysTogether = daysBetween(startDay, until) + 1
  }

  // 花最多的分类
  const byCategory = {}
  for (const e of expenses) byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount_cents
  const top = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0]

  return {
    letter,
    firstNote: firstNote && { ...firstNote, day: `${new Date(firstNote.created_at).getMonth() + 1} 月 ${new Date(firstNote.created_at).getDate()} 日` },
    isCurrentYear,
    daysTogether,
    missMine,
    missTheirs,
    notes,
    spentCents: expenses.reduce((sum, e) => sum + e.amount_cents, 0),
    topCategory: top ? { value: top[0], cents: top[1] } : null,
    dates,
    memories,
    places,
    photos,
    answers: Math.min(answersMine, them ? answersTheirs : answersMine), // 两个人都答了的(大约)
    gymMine,
    gymTheirs,
    statusMine: mostCommon(statuses.filter((s) => s.user_id === me).map((s) => s.mood)),
    statusTheirs: mostCommon(statuses.filter((s) => s.user_id === them).map((s) => s.mood)),
    savedCents: deposits.reduce((sum, d) => sum + d.amount_cents, 0),
    goalsDone,
  }
}

// 数字跳动:这一页出现时,数字从 0 很快地数到真的数字(像 Spotify Wrapped)。
// "RM1,860"、"326" 这种都可以:只动中间的数字,前后的字(RM)不变。不是数字(像状态文字)就直接显示
const SLIDE_MS = 5000 // 每页停几毫秒,自动跳下一页
function CountUp({ value, active }) {
  const ref = useRef(null)
  const text = String(value)
  const m = text.match(/^(\D*)([\d,]+)(.*)$/)
  useEffect(() => {
    const el = ref.current
    if (!active || !m || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const target = Number(m[2].replace(/,/g, ''))
    const withComma = m[2].includes(',')
    const start = performance.now()
    let frame
    function step(now) {
      const t = Math.min(1, (now - start) / 900)
      const n = Math.round(target * (1 - (1 - t) ** 4)) // 一开始数很快,快到的时候慢下来
      el.textContent = m[1] + (withComma ? n.toLocaleString('en-US') : String(n)) + m[3]
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      el.textContent = text
    }
    // 只在"这一页出现"的那一刻数一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, text])
  return <span ref={ref}>{text}</span>
}

// 年度回顾:一页一件事,自动往下播(像限时动态:上面一条条进度条,点右边下一页、点左边上一页、按住暂停),也可以左右滑
function Recap() {
  const { user, partner, partnerName, getProfile, profilesLoaded } = useProfile()
  const thisYear = new Date().getFullYear()
  // 网址可以指定看哪一年(首页一月的入口会带 ?year=去年)
  const [params] = useSearchParams()
  const [year, setYear] = useState(() => Number(params.get('year')) || thisYear)
  // ?days=100:看"在一起的前 100 天"(第 100 天那天从首页 / 惊喜过来)
  const days = Number(params.get('days')) || null
  const [mainDate, setMainDate] = useState(null)
  const [firstYear, setFirstYear] = useState(thisYear)
  const [slides, setSlides] = useState(null)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false) // 手指按住:暂停
  const trackRef = useRef(null)
  const pressRef = useRef(null) // 这一下是"点"还是"按住 / 滑":记下按下去的位置和时间
  const holdTimer = useRef(null)

  // 从在一起那年开始,每年都可以看
  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('date')
      .eq('is_main', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!data?.date) return setMainDate(false)
        setMainDate(data.date)
        setFirstYear(Math.min(thisYear, Number(data.date.slice(0, 4))))
      })
  }, [thisYear])

  useEffect(() => {
    // 看前 N 天要先知道在一起那天
    if (days && mainDate === null) return
    // 也要等两个人的资料拿回来:不然对方的资料晚一点到,整个回顾会从第一页重新来一次
    if (!profilesLoaded) return
    let alive = true
    setSlides(null)
    setIndex(0)
    trackRef.current?.scrollTo({ left: 0 })
    const range = days && mainDate ? { start: mainDate, end: addDays(mainDate, days) } : null
    loadYear(year, user.id, partner?.id, range).then((data) => {
      if (!alive) return
      setSlides(
        buildSlides(
          year,
          data,
          {
            other: partnerName,
            category: (v) => getCategory(v).label,
            status: (v) => statusLabel(v),
            name: (id) => getProfile(id)?.name ?? '',
          },
          range ? { days } : null,
        ),
      )
    })
    return () => {
      alive = false
    }
    // getProfile 每次都是新的函数,不放进来(不然会一直重新拿)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, user.id, partner?.id, partnerName, days, mainDate, profilesLoaded])

  // 滑到第几页:看哪一页在正中间
  // 程序自己在滑(自动下一页、点一下)的时候,页数已经先改好了;滑动过程中的位置都不管,
  // 等滑动完全停下来(150ms 没有再动)才恢复"看位置算第几页"(给手指自己滑的时候用)。
  // 不然滑到一半、或滑到以后多来一次位置,页数会被改回去又改回来,数字会重新数一次
  const goingTo = useRef(null)
  const settleTimer = useRef(null)
  function onScroll() {
    const el = trackRef.current
    if (!el) return
    if (goingTo.current !== null) {
      clearTimeout(settleTimer.current)
      settleTimer.current = setTimeout(() => (goingTo.current = null), 150)
      return
    }
    const i = Math.round(el.scrollLeft / el.clientWidth)
    if (i !== index) setIndex(i)
  }

  function go(i) {
    const el = trackRef.current
    if (!el || !slides || i < 0 || i >= slides.length) return
    goingTo.current = i
    el.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    setIndex(i)
  }

  // 按下去:0.2 秒还没放开就当"按住",暂停
  function pressStart(e) {
    // 手指碰到了:接下来的滑动是手指的,照位置算页数
    goingTo.current = null
    pressRef.current = { x: e.clientX, y: e.clientY, t: Date.now() }
    clearTimeout(holdTimer.current)
    holdTimer.current = setTimeout(() => setPaused(true), 200)
  }

  // 放开:很快(0.35 秒内)、几乎没动 = "点一下",点左边三分之一回上一页,其他地方下一页;按住的就继续播
  function pressEnd(e) {
    clearTimeout(holdTimer.current)
    setPaused(false)
    const p = pressRef.current
    pressRef.current = null
    if (!p || e.type !== 'pointerup') return
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y)
    if (moved > 10 || Date.now() - p.t > 350) return
    const box = trackRef.current.getBoundingClientRect()
    go(e.clientX - box.left < box.width / 3 ? index - 1 : index + 1)
  }

  const years = []
  for (let y = thisYear; y >= firstYear; y--) years.push(y)

  return (
    <div className="recap-page">
      <TopNav title={days ? `前 ${days} 天` : '年度回顾'} back />

      {!days && years.length > 1 && (
        <div className="recap-years" role="tablist">
          {years.map((y) => (
            <button key={y} role="tab" aria-selected={y === year} className={`recap-year${y === year ? ' is-on' : ''}`} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      )}

      {slides === null ? (
        <div className="recap-slide skeleton recap-skeleton" aria-hidden="true" />
      ) : (
        <>
          {/* 上面一条条进度条:看过的满、现在这条慢慢填满(填满就自动下一页)、还没看的空 */}
          <div className="recap-progress" aria-hidden="true">
            {slides.map((s, i) => (
              <span key={s.key} className="recap-progress-bar">
                <span
                  key={i === index ? `on-${index}` : 'off'}
                  className={`recap-progress-fill${i < index ? ' is-done' : i === index ? ' is-on' : ''}${paused ? ' is-paused' : ''}`}
                  style={{ '--slide-ms': `${SLIDE_MS}ms` }}
                  onAnimationEnd={i === index && i < slides.length - 1 ? () => go(index + 1) : undefined}
                />
              </span>
            ))}
          </div>
          <div
            className="recap-track"
            ref={trackRef}
            onScroll={onScroll}
            onPointerDown={pressStart}
            onPointerUp={pressEnd}
            onPointerCancel={pressEnd}
            onPointerLeave={pressEnd}
            onContextMenu={(e) => e.preventDefault()}
          >
            {slides.map((s, i) => (
              <section key={s.key} className={`recap-slide is-${s.kind ?? 'stat'}${i === index ? ' is-in' : ''}`} aria-label={`${i + 1} / ${slides.length}`}>
                {s.kind === 'intro' && <RedThread className="recap-thread" />}
                {s.kicker && <p className="recap-kicker">{s.kicker}</p>}
                {s.big !== undefined && (
                  <p className={`recap-big${s.big === '∞' ? ' is-symbol' : ''}`}>
                    {s.kind === 'intro' || s.kind === 'outro' || s.kind === 'quote' ? s.big : <CountUp value={s.big} active={i === index} />}
                    {s.unit && <span className="recap-unit">{s.unit}</span>}
                  </p>
                )}
                {s.line && <p className="recap-line">{s.line}</p>}
                {s.kind === 'intro' && <p className="recap-hint">点右边看下一页</p>}
                {s.kind === 'outro' && <Knot width={96} className="recap-knot" />}
                {s.kind === 'letter' && (
                  // 长信:这一页里面可以上下滑着读
                  <div className="recap-letter">
                    <p className="recap-letter-body">{s.body}</p>
                    <p className="recap-letter-from">— {s.from}</p>
                  </div>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default Recap
