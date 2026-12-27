import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { EVENT_KINDS, buildMonth, monthDays } from '../lib/calendar'
import { dayHeading, shiftMonth, todayStr } from '../lib/dates'
import { vanish } from '../lib/vanish'
import MeetCountdown from '../components/MeetCountdown'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import './Calendar.css'


const KIND_LABEL = {
  anniv: '纪念日',
  date: '约会',
  bill: '固定支出',
  letter: '时光胶囊',
  ...Object.fromEntries(EVENT_KINDS.map((k) => [k.value, k.label])),
}

// 一起的日历:纪念日、约会、固定支出、信、自己加的事都在这里
function Calendar() {
  const { user, partnerName, getProfile } = useProfile()
  const today = todayStr()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [picked, setPicked] = useState(today)
  const [sources, setSources] = useCachedState('page:calendar', null)
  const [missingTable, setMissingTable] = useState(false)
  const [adding, setAdding] = useState(null) // { title, kind, start, end }
  const [error, setError] = useState('')
  const other = partnerName ?? 'ta'

  // 和月份无关的(纪念日、固定支出、还没到日子的信):进来拿一次就好,换月份不用再拿
  const [fixed, setFixed] = useCachedState('page:calendarFixed', { anniversaries: [], bills: [], sealed: [] })
  useEffect(() => {
    Promise.all([
      supabase.from('anniversaries').select('id, title, date, is_main'),
      supabase.from('recurring_expenses').select('id, title, amount_cents, day_of_month'),
      supabase.rpc('sealed_letters'),
    ]).then(([anniv, bills, sealed]) =>
      // 拿不到的那一样就留着上次的
      setFixed((old) => ({
        anniversaries: anniv.data ?? old.anniversaries,
        bills: bills.data ?? old.bills,
        sealed: sealed.data ?? old.sealed,
      })),
    )
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 这个月的:约会、能打开的信、自己加的事
  async function load(m = month) {
    const days = monthDays(m)
    const first = days[0]
    const last = days[days.length - 1]
    const [y, mm] = m.split('-').map(Number)
    const startTs = new Date(y, mm - 1, 1).toISOString()
    const endTs = new Date(y, mm, 1).toISOString()
    const [dates, letters, events] = await Promise.all([
      supabase.from('date_invites').select('id, title, starts_at, status').gte('starts_at', startTs).lt('starts_at', endTs),
      supabase.from('letters').select('id, from_user, to_user, open_on').gte('open_on', first).lte('open_on', last),
      supabase.from('calendar_events').select('*').lte('start_day', last).gte('end_day', first),
    ])
    setMissingTable(Boolean(events.error))
    setSources((old) => {
      const last = old?.month === m ? old : {} // 拿不到就留着这个月上次的
      return {
        month: m,
        dates: dates.data ?? last.dates ?? [],
        letters: letters.data ?? last.letters ?? [],
        events: events.data ?? last.events ?? [],
      }
    })
  }

  useRealtime('calendar', ['calendar_events'], () => load(month), [month])

  // 信:写给我的 → "ta 的信可以打开";我写给 ta 的 → "ta 可以打开你的信"
  const nameOf = (id) => getProfile(id)?.name ?? other
  const letterItems = [
    ...fixed.sealed.filter((l) => l.open_on.startsWith(month)).map((l) => ({ id: l.id, open_on: l.open_on, title: `${nameOf(l.from_user)}的信可以打开` })),
    ...(sources?.letters ?? []).map((l) => ({
      id: l.id,
      open_on: l.open_on,
      title: l.to_user === user.id ? (l.from_user === user.id ? '写给自己的信可以打开' : `${nameOf(l.from_user)}的信可以打开`) : `${other}可以打开你的信`,
    })),
  ]

  const loading = sources?.month !== month
  const byDay = !loading ? buildMonth(month, { ...fixed, ...sources, letters: letterItems }) : {}
  const days = monthDays(month)
  const [y, m] = month.split('-').map(Number)
  const blanks = new Date(y, m - 1, 1).getDay()

  function changeMonth(delta) {
    const next = shiftMonth(month, delta)
    setMonth(next)
    setPicked(next === today.slice(0, 7) ? today : `${next}-01`)
  }

  function openAdd() {
    setError('')
    const start = picked
    setAdding({ title: '', kind: 'exam', start, end: start })
  }

  async function save() {
    if (!adding.title.trim() || adding.end < adding.start) return
    const { error } = await supabase
      .from('calendar_events')
      .insert({ title: adding.title.trim(), kind: adding.kind, start_day: adding.start, end_day: adding.end })
    if (error) return setError(missingTable ? '还没设置好:要先在 Supabase 运行 supabase/calendar_events.sql' : error.message)
    setAdding(null)
    load(month)
  }

  async function remove(item) {
    const { error } = await supabase.from('calendar_events').delete().eq('id', item.event.id)
    if (error) return
    await vanish(`cal-${item.key}`, () =>
      setSources((s) => ({ ...s, events: s.events.filter((e) => e.id !== item.event.id) })),
    )
  }

  const pickedItems = byDay[picked] ?? []

  return (
    <div className="cal-page">
      <TopNav title="日历" back />
      {/* 下次见面:点一下设日子(放假不见面、周末约了) */}
      <MeetCountdown variant="row" />

      <button className="fab" onClick={openAdd} aria-label="加一件事">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      <div className="cal-month">
        <span className="cal-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="cal-month-arrow" onClick={() => changeMonth(-1)} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="cal-month-arrow" onClick={() => changeMonth(1)} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>

      <div className="cal-grid">
        {'日一二三四五六'.split('').map((w) => (
          <span key={w} className="cal-weekday">
            {w}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {days.map((day) => {
          const items = byDay[day] ?? []
          // 考试周、旅行这种跨好几天的:那几格淡淡上色
          const span = items.find((i) => i.event && i.event.start_day !== i.event.end_day)
          return (
            <button
              key={day}
              className={`cal-cell${day === today ? ' is-today' : ''}${day === picked ? ' is-picked' : ''}${span ? ` has-span kind-${span.kind}` : ''}`}
              onClick={() => setPicked(day)}
              aria-label={`${dayHeading(day)}${items.length ? ` ${items.map((i) => i.title).join('、')}` : ''}`}
            >
              <span className="cal-cell-date">{Number(day.slice(8))}</span>
              <span className="cal-dots" aria-hidden="true">
                {loading ? (
                  <span className="skeleton cal-dot-skeleton" />
                ) : (
                  items.slice(0, 3).map((i) => <span key={i.key} className={`cal-dot kind-${i.kind}`} />)
                )}
              </span>
            </button>
          )
        })}
      </div>

      {picked && (
        <section className="cal-detail">
          <h2 className="cal-detail-title">{picked === today ? '今天' : dayHeading(picked)}</h2>
          {!loading && pickedItems.length === 0 && <p className="cal-muted">没有事,适合约会</p>}
          <ul className="cal-items">
            {pickedItems.map((item) => {
              const body = (
                <>
                  <span className={`cal-bar kind-${item.kind}`} aria-hidden="true" />
                  <span className="cal-item-text">
                    <span className="cal-item-title">{item.title}</span>
                    <span className="cal-muted">
                      {KIND_LABEL[item.kind]}
                      {item.sub ? ` · ${item.sub}` : ''}
                    </span>
                  </span>
                </>
              )
              return (
                <li key={item.key} className="cal-item" data-vanish={`cal-${item.key}`}>
                  {item.to ? (
                    <Link to={item.to} className="cal-item-main">
                      {body}
                    </Link>
                  ) : (
                    <span className="cal-item-main">{body}</span>
                  )}
                  {item.event && (
                    <button className="cal-x" onClick={() => remove(item)} aria-label={`删掉${item.title}`}>
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M2 2l10 10M12 2L2 12" />
                      </svg>
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {adding && (
        <Sheet title="加到日历" onClose={() => setAdding(null)}>
          <div className="cal-form">
            <input
              className="sheet-input"
              placeholder="比如:期末考试周"
              maxLength={30}
              value={adding.title}
              onChange={(e) => setAdding({ ...adding, title: e.target.value })}
            />
            <div className="cal-kinds" role="radiogroup" aria-label="种类">
              {EVENT_KINDS.map((k) => (
                <button
                  key={k.value}
                  type="button"
                  role="radio"
                  aria-checked={adding.kind === k.value}
                  className={`cal-kind${adding.kind === k.value ? ' is-on' : ''}`}
                  onClick={() => setAdding({ ...adding, kind: k.value })}
                >
                  <span className={`cal-dot kind-${k.value}`} aria-hidden="true" />
                  {k.label}
                </button>
              ))}
            </div>
            <div className="cal-range">
              <label className="cal-field">
                开始
                <input
                  className="sheet-input"
                  type="date"
                  value={adding.start}
                  onChange={(e) => e.target.value && setAdding({ ...adding, start: e.target.value, end: adding.end < e.target.value ? e.target.value : adding.end })}
                />
              </label>
              <label className="cal-field">
                结束
                <input
                  className="sheet-input"
                  type="date"
                  min={adding.start}
                  value={adding.end}
                  onChange={(e) => e.target.value && setAdding({ ...adding, end: e.target.value })}
                />
              </label>
            </div>
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary cal-full" disabled={!adding.title.trim()} onClick={save}>
              加进去
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Calendar
