import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { haptic } from '../lib/haptic'
import { vanish } from '../lib/vanish'
import { dayHeading, parseDate, todayStr } from '../lib/dates'
import { addDays, clock, duration, hourRange, itemsOn, sharedGaps, weekOf, withLanes } from '../lib/schedule'
import { Icon } from '../components/Graphics'
import Sheet from '../components/Sheet'
import TopNav from '../components/TopNav'
import ScheduleLinks from '../components/ScheduleLinks'
import './Schedule.css'

const HOUR = 44 // 一个小时画多高(px)
// 接上的日历比较私人:只留在内存,不写进手机
const PRIVATE = { memoryOnly: true }

const hhmm = (time) => time.slice(0, 5)
const shortDay = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`

// 行程:一天的时间表,左边自己、右边对方,中间标出都有空的时间。
// 行程有两种来源:自己加的(schedule_events)、从 Google / iCloud 带进来的(只能看)
function Schedule() {
  const { user, partner, partnerName } = useProfile()
  const today = todayStr()
  const [day, setDay] = useState(today)
  const week = weekOf(day)
  const weekKey = week[0]
  const [data, setData] = useCachedState('page:schedule', null, PRIVATE) // { week, events, linked }
  const [links, setLinks] = useCachedState('page:scheduleLinks', [], PRIVATE) // 我接上的日历
  const [loadError, setLoadError] = useState('')
  const [sheet, setSheet] = useState(null) // { kind: 'edit', event?, ... } | { kind: 'view', item } | { kind: 'links' }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const last = addDays(weekKey, 6)
    const [events, linked, mine] = await Promise.all([
      // 一次的只拿这个星期的;每星期的只要开始了就拿,哪几天有在 lib/schedule.js 算
      supabase.from('schedule_events').select('*').lte('day', last).or(`weekly.eq.true,day.gte.${weekKey}`),
      supabase.rpc('linked_events_between', {
        p_from: parseDate(weekKey).toISOString(),
        p_to: parseDate(addDays(last, 1)).toISOString(),
        p_first: weekKey,
        p_last: last,
      }),
      supabase.from('linked_calendars').select('id, source, name, show_details, error').order('name'),
    ])
    if (events.error) return setLoadError('拿不到行程,等一下再试')
    setLoadError('')
    setData((old) => ({ week: weekKey, events: events.data, linked: linked.data ?? (old?.week === weekKey ? old.linked : []) }))
    if (mine.data) setLinks(mine.data)
  }
  useRealtime('schedule', ['schedule_events'], load, [weekKey])

  // 打开这一页时,请云端小程序去看 Google / iCloud 有没有新的(10 分钟内看过就不会再去)
  const [synced, setSynced] = useState(0)
  useEffect(() => {
    let on = true
    supabase.functions
      .invoke('calendar-sync', { body: { action: 'sync' } })
      .then(({ data }) => on && data?.updated && setSynced((n) => n + 1))
      .catch(() => {}) // 没网络:先看上次拿到的
    return () => {
      on = false
    }
  }, [])
  useEffect(() => {
    if (synced) load()
  }, [synced]) // eslint-disable-line react-hooks/exhaustive-deps

  const loading = data?.week !== weekKey
  const all = (d) => (loading ? [] : itemsOn(d, data.events, data.linked))
  const items = all(day)
  const mine = items.filter((i) => i.user_id === user.id)
  const theirs = items.filter((i) => i.user_id !== user.id)
  const { from, to } = hourRange(items)
  const top = (min) => ((min - from * 60) / 60) * HOUR
  const gaps = sharedGaps(mine, theirs)
  const people = [
    { who: 'me', name: '我', items: mine },
    { who: 'her', name: partnerName ?? 'ta', items: theirs },
  ]

  function pickWeek(delta) {
    setDay(addDays(day, delta * 7))
  }

  // ---- 加 / 改 / 删 ----
  function openAdd() {
    setError('')
    setSheet({ kind: 'edit', title: '', day, start: '10:00', end: '11:00', weekly: false })
  }

  function openItem(item) {
    setError('')
    const e = item.event
    if (!e || e.user_id !== user.id) return setSheet({ kind: 'view', item })
    setSheet({ kind: 'edit', event: e, title: e.title, day: e.day, start: hhmm(e.start_time), end: hhmm(e.end_time), weekly: e.weekly })
  }

  async function save() {
    if (busy) return
    setBusy(true)
    const { event, title, day: on, start, end, weekly } = sheet
    const row = { title: title.trim(), day: on, start_time: start, end_time: end, weekly }
    // 改成"不用每星期",或开始那天改到结束那天后面:以前的结束日就不算了
    const until = weekly && event?.until && event.until >= on ? event.until : null
    const { error } = event
      ? await supabase.from('schedule_events').update({ ...row, until }).eq('id', event.id)
      : await supabase.from('schedule_events').insert(row)
    setBusy(false)
    if (error) return setError(`没存进去:${error.message}`)
    haptic()
    setSheet(null)
    if (!event) setDay(on)
    load()
  }

  // 删除要点两次。每星期的有两种:只有这一次不用,或从这一次起都不用(以前的留着)
  async function remove(how) {
    if (sheet.confirm !== how) return setSheet({ ...sheet, confirm: how })
    if (busy) return
    setBusy(true)
    const { event } = sheet
    const table = supabase.from('schedule_events')
    const change = how === 'once' ? { skip_days: [...(event.skip_days ?? []), day] } : how === 'after' && day > event.day ? { until: addDays(day, -1) } : null
    const { error } = change ? await table.update(change).eq('id', event.id) : await table.delete().eq('id', event.id)
    setBusy(false)
    if (error) return setError(`没删掉:${error.message}`)
    setSheet(null)
    await vanish(`schedule-${event.id}`, () =>
      setData((d) => ({
        ...d,
        events: change ? d.events.map((e) => (e.id === event.id ? { ...e, ...change } : e)) : d.events.filter((e) => e.id !== event.id),
      })),
    )
  }

  const broken = links.find((l) => l.error)
  const allDay = items.some((i) => i.allDay)
  const timed = items.some((i) => !i.allDay)

  return (
    <div className="sch-page">
      <TopNav
        title="行程"
        back
        right={
          <button type="button" className="top-nav-action" aria-label="接上别的日历" onClick={() => setSheet({ kind: 'links' })}>
            <Icon name="link" size={20} />
          </button>
        }
      />

      <button className="fab" onClick={openAdd} aria-label="加行程">
        <Icon name="plus" size={24} />
      </button>

      <div className="sch-month">
        <span className="sch-month-label">
          {Number(day.slice(0, 4)) === Number(today.slice(0, 4)) ? '' : `${day.slice(0, 4)} 年 `}
          {Number(day.slice(5, 7))} 月
        </span>
        <button className="sch-arrow" onClick={() => pickWeek(-1)} aria-label="上个星期">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="sch-arrow" onClick={() => pickWeek(1)} aria-label="下个星期">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
        {day !== today && (
          <button className="sch-today" onClick={() => setDay(today)}>
            今天
          </button>
        )}
      </div>

      <div className="sch-week">
        {week.map((d, i) => {
          const has = all(d)
          return (
            <button key={d} className={`sch-day${d === today ? ' is-today' : ''}${d === day ? ' is-picked' : ''}`} aria-pressed={d === day} aria-label={dayHeading(d)} onClick={() => setDay(d)}>
              <span className="sch-weekday">{'日一二三四五六'[i]}</span>
              <span className="sch-date">{Number(d.slice(8))}</span>
              <span className="sch-dots" aria-hidden="true">
                {has.some((x) => x.user_id === user.id) && <span className="sch-dot is-me" />}
                {has.some((x) => x.user_id !== user.id) && <span className="sch-dot is-her" />}
              </span>
            </button>
          )
        })}
      </div>

      {loadError && <p className="sch-error">{loadError}</p>}
      {broken && (
        <button className="sch-broken" onClick={() => setSheet({ kind: 'links' })}>
          {broken.name || (broken.source === 'icloud' ? 'iCloud 日历' : 'Google Calendar')} 没更新到 ›
        </button>
      )}

      <div className="sch-people">
        {people.map((p) => (
          <span key={p.who} className="sch-person">
            <span className={`sch-dot is-${p.who}`} aria-hidden="true" />
            <span className="sch-person-name">{p.name}</span>
          </span>
        ))}
      </div>

      {loading && !loadError ? (
        <div className="sch-skeleton" aria-hidden="true">
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      ) : items.length === 0 ? (
        !loadError && <p className="sch-empty">{day === today ? '今天' : '这天'}都没有行程</p>
      ) : (
        <>
          {allDay && (
            <div className="sch-allday">
              {people.map((p) => (
                <div key={p.who} className="sch-allday-col">
                  {p.items
                    .filter((i) => i.allDay)
                    .map((i) => (
                      <button key={i.key} className={`sch-chip is-${p.who}`} onClick={() => openItem(i)}>
                        {i.title}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          )}
          {timed && (
            <div className="sch-table" style={{ height: (to - from) * HOUR }}>
              {Array.from({ length: to - from + 1 }, (_, i) => (
                <div key={i} className="sch-line" style={{ top: i * HOUR }}>
                  <span>{from + i}:00</span>
                </div>
              ))}
              {gaps.map((g) => (
                <div key={g.start} className="sch-gap" style={{ top: top(g.start), height: ((g.end - g.start) / 60) * HOUR - 3 }}>
                  都有空 {duration(g.end - g.start)}
                </div>
              ))}
              {people.map((p) => (
                <div key={p.who} className={`sch-col is-${p.who}`}>
                  {withLanes(p.items.filter((i) => !i.allDay)).map((i) => {
                    const height = Math.max(((i.end - i.start) / 60) * HOUR - 3, 22)
                    return (
                      <button
                        key={i.key}
                        data-vanish={i.event ? `schedule-${i.event.id}` : undefined}
                        className={`sch-block${height < 40 ? ' is-short' : ''}${i.busy ? '' : ' is-free'}`}
                        style={{ top: top(i.start), height, left: `${(i.lane / i.lanes) * 100}%`, width: `calc(${100 / i.lanes}% - ${i.lanes > 1 ? 2 : 0}px)` }}
                        onClick={() => openItem(i)}
                      >
                        <span className="sch-block-title">{i.title}</span>
                        <span className="sch-block-time">
                          {clock(i.start)} – {clock(i.end)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* 加 / 改自己的 */}
      {sheet?.kind === 'edit' && (
        <Sheet title={sheet.event ? '改行程' : '加行程'} onClose={() => setSheet(null)}>
          <div className="sch-form">
            <input className="sheet-input" placeholder="比如:剪头发" maxLength={60} value={sheet.title} onChange={(e) => setSheet({ ...sheet, title: e.target.value })} aria-label="名字" />
            <label className="sch-field">
              {sheet.weekly ? '从哪一天开始' : '哪一天'}
              <input className="sheet-input" type="date" value={sheet.day} onChange={(e) => e.target.value && setSheet({ ...sheet, day: e.target.value })} />
            </label>
            <div className="sch-times">
              <label className="sch-field">
                开始
                <input className="sheet-input" type="time" value={sheet.start} onChange={(e) => e.target.value && setSheet({ ...sheet, start: e.target.value })} />
              </label>
              <label className="sch-field">
                结束
                <input className="sheet-input" type="time" value={sheet.end} onChange={(e) => e.target.value && setSheet({ ...sheet, end: e.target.value })} />
              </label>
            </div>
            <div className="settings-group">
              <div className="settings-row">
                <span>每个星期{'日一二三四五六'[parseDate(sheet.day).getDay()]}都有</span>
                <button type="button" className={`switch${sheet.weekly ? ' is-on' : ''}`} role="switch" aria-checked={sheet.weekly} aria-label="每个星期都有" onClick={() => setSheet({ ...sheet, weekly: !sheet.weekly })} />
              </div>
            </div>
            {sheet.end <= sheet.start && <p className="sheet-error">结束要比开始晚</p>}
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary sch-full" disabled={busy || !sheet.title.trim() || sheet.end <= sheet.start} onClick={save}>
              {sheet.event ? '保存' : '加进去'}
            </button>
            {sheet.event && !sheet.event.weekly && (
              <button className="sch-delete" onClick={() => remove('all')}>
                {sheet.confirm === 'all' ? '再点一次,确定删除' : '删除'}
              </button>
            )}
            {sheet.event?.weekly && (
              <>
                <button className="sch-delete" onClick={() => remove('once')}>
                  {sheet.confirm === 'once' ? '再点一次,确定删除' : `只删 ${shortDay(day)} 这一次`}
                </button>
                <button className="sch-delete" onClick={() => remove('after')}>
                  {sheet.confirm === 'after' ? '再点一次,确定删除' : `${shortDay(day)} 起都删掉`}
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}

      {/* 对方的、从别的日历来的:只能看 */}
      {sheet?.kind === 'view' && (
        <Sheet title={sheet.item.title} onClose={() => setSheet(null)}>
          <p className="sch-view">
            {dayHeading(day)} · {sheet.item.allDay ? '整天' : `${clock(sheet.item.start)} – ${clock(sheet.item.end)}`}
          </p>
        </Sheet>
      )}

      {sheet?.kind === 'links' && <ScheduleLinks links={links} other={partner ? (partnerName ?? 'ta') : 'ta'} userId={user.id} onChange={load} onClose={() => setSheet(null)} />}
    </div>
  )
}

export default Schedule
