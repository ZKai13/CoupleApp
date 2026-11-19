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

async function loadYear(year, me, them) {
  const start = `${year}-01-01`
  const end = `${year + 1}-01-01`
  const startTs = `${start}T00:00:00+08:00`
  const endTs = `${end}T00:00:00+08:00`
  const head = (table) => supabase.from(table).select('*', { count: 'exact', head: true })
  const isCurrentYear = year === new Date().getFullYear()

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

// 年度回顾:一页一件事,左右滑
function Recap() {
  const { user, partner, partnerName } = useProfile()
  const thisYear = new Date().getFullYear()
  // 网址可以指定看哪一年(首页一月的入口会带 ?year=去年)
  const [params] = useSearchParams()
  const [year, setYear] = useState(() => Number(params.get('year')) || thisYear)
  const [firstYear, setFirstYear] = useState(thisYear)
  const [slides, setSlides] = useState(null)
  const [index, setIndex] = useState(0)
  const trackRef = useRef(null)

  // 从在一起那年开始,每年都可以看
  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('date')
      .eq('is_main', true)
      .maybeSingle()
      .then(({ data }) => data?.date && setFirstYear(Math.min(thisYear, Number(data.date.slice(0, 4)))))
  }, [thisYear])

  useEffect(() => {
    let alive = true
    setSlides(null)
    setIndex(0)
    trackRef.current?.scrollTo({ left: 0 })
    loadYear(year, user.id, partner?.id).then((data) => {
      if (!alive) return
      setSlides(
        buildSlides(year, data, {
          other: partnerName,
          category: (v) => getCategory(v).label,
          status: (v) => statusLabel(v),
        }),
      )
    })
    return () => {
      alive = false
    }
  }, [year, user.id, partner?.id, partnerName])

  // 滑到第几页:看哪一页在正中间
  function onScroll() {
    const el = trackRef.current
    if (!el) return
    const i = Math.round(el.scrollLeft / el.clientWidth)
    if (i !== index) setIndex(i)
  }

  function go(i) {
    const el = trackRef.current
    el?.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  const years = []
  for (let y = thisYear; y >= firstYear; y--) years.push(y)

  return (
    <div className="recap-page">
      <TopNav title="年度回顾" back />

      {years.length > 1 && (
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
          <div className="recap-track" ref={trackRef} onScroll={onScroll}>
            {slides.map((s, i) => (
              <section key={s.key} className={`recap-slide is-${s.kind ?? 'stat'}${i === index ? ' is-in' : ''}`} aria-label={`${i + 1} / ${slides.length}`}>
                {s.kind === 'intro' && <RedThread className="recap-thread" />}
                {s.kicker && <p className="recap-kicker">{s.kicker}</p>}
                <p className="recap-big">
                  {s.big}
                  {s.unit && <span className="recap-unit">{s.unit}</span>}
                </p>
                {s.line && <p className="recap-line">{s.line}</p>}
                {s.kind === 'intro' && <p className="recap-hint">往左滑</p>}
                {s.kind === 'outro' && <Knot width={96} className="recap-knot" />}
              </section>
            ))}
          </div>
          <div className="recap-dots">
            {slides.map((s, i) => (
              <button key={s.key} className={`recap-dot${i === index ? ' is-on' : ''}`} aria-label={`第 ${i + 1} 页`} onClick={() => go(i)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default Recap
