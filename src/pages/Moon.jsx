import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { haptic } from '../lib/haptic'
import { vanish } from '../lib/vanish'
import { parseDate, shiftMonth, toDateStr, todayStr } from '../lib/dates'
import { isFertile, periodSummary } from '../lib/periods'
import { PROTECTIONS, SLOTS, moonStats, slotNow } from '../lib/moons'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import SkeletonRows from '../components/SkeletonRows'
import './Moon.css'

// 「月亮」:我们俩的亲密记录(名字故意取得低调)。
// 打开先盖一层模糊,点一下才看得到;不发通知、不进回顾、不进日历。
// 有经期记录(自己的,或对方分享的月历)的话,容易怀孕的日子会标出来;没做保护又在那几天,记的时候提醒一下。
// 需要运行 supabase/moons.sql

export const MOON_ICON = 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'

function MoonIcon({ size = 16, filled = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={MOON_ICON} />
    </svg>
  )
}

const label = (list, value) => list.find((x) => x.value === value)?.label
const niceDay = (str) => {
  const d = parseDate(str)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${'日一二三四五六'[d.getDay()]}`
}

// 只留在内存,不写进手机
const PRIVATE = { memoryOnly: true }

function Moon() {
  const today = todayStr()
  const [moons, setMoons] = useCachedState('page:moons', null, PRIVATE) // null = 还在拿
  const [periods, setPeriods] = useCachedState('page:moonPeriods', [], PRIVATE) // 算容易怀孕的日子用(自己的,没有就用对方分享的)
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState(false) // 打开先模糊,点一下才显示
  const [month, setMonth] = useState(today.slice(0, 7))
  const [sheet, setSheet] = useState(null) // 正在记 / 改的那一个

  async function load() {
    const { data, error } = await supabase.from('moons').select('*').order('day', { ascending: false }).order('created_at', { ascending: false })
    if (error) {
      setError('还没设置好:要先在 Supabase 运行 supabase/moons.sql')
      return
    }
    setError('')
    setMoons(data)
    // 经期:拿不到(没跑 SQL、对方没分享)就不标
    const mine = await supabase.from('periods').select('start_on, end_on').then((r) => r, () => ({ data: null }))
    if (mine.data?.length) return setPeriods(mine.data)
    const theirs = await supabase.rpc('partner_periods').then((r) => r, () => ({ data: null }))
    setPeriods(theirs.data ?? [])
  }
  useRealtime('moons', ['moons'], load)

  const list = moons ?? []
  const stats = moonStats(list, today)
  const summary = periodSummary(periods, today)
  const fertile = (day) => periods.length > 0 && isFertile(day, periods, summary)

  function openNew(day = today) {
    setError('')
    setSheet({ day, slot: day === today ? slotNow() : null, protection: null, rating: null, note: '' })
  }

  async function save() {
    const { id, day, slot, protection, rating, note } = sheet
    const row = { day, slot, protection, rating, note: note.trim() || null }
    const { error } = id ? await supabase.from('moons').update(row).eq('id', id) : await supabase.from('moons').insert(row)
    if (error) return setError(error.message)
    haptic()
    setSheet(null)
    load()
  }

  async function remove() {
    if (!sheet.confirm) return setSheet({ ...sheet, confirm: true })
    const { id } = sheet
    const { error } = await supabase.from('moons').delete().eq('id', id)
    if (error) return setError(error.message)
    setSheet(null)
    await vanish(`moon-${id}`, () => setMoons((all) => all.filter((m) => m.id !== id)))
  }

  // 月历
  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const blanks = new Date(y, m - 1, 1).getDay()
  const countOn = (day) => list.filter((x) => x.day === day).length

  return (
    <div className="moon-page">
      <TopNav title="月亮" back />

      <div className={`moon-content${revealed ? '' : ' is-veiled'}`} aria-hidden={!revealed}>
        {moons === null ? (
          !error && <SkeletonRows count={3} height={64} />
        ) : (
          <>
            {/* 三个数字 */}
            <div className="moon-stats">
              <div className="moon-stat is-main">
                <span className="moon-stat-number">{stats.thisMonth}</span>
                <span className="moon-stat-label">这个月</span>
              </div>
              <div className="moon-stat">
                <span className="moon-stat-number">{stats.sinceLast ?? '—'}</span>
                <span className="moon-stat-label">{stats.sinceLast === 0 ? '就是今天' : '天前'}</span>
              </div>
              <div className="moon-stat">
                <span className="moon-stat-number">{stats.perWeek}</span>
                <span className="moon-stat-label">平均一周</span>
              </div>
            </div>

            {/* 月历:有月亮的那天一弯小月亮;容易怀孕的日子底下一条虚线 */}
            <div className="moon-month">
              <span className="moon-month-label">{month.replace('-', ' 年 ')} 月</span>
              <button className="moon-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 3L5 8l5 5" />
                </svg>
              </button>
              <button className="moon-arrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 3l5 5-5 5" />
                </svg>
              </button>
            </div>
            <div className="moon-cal">
              {'日一二三四五六'.split('').map((w) => (
                <span key={w} className="moon-weekday">
                  {w}
                </span>
              ))}
              {Array.from({ length: blanks }, (_, i) => (
                <span key={`b${i}`} />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = toDateStr(new Date(y, m - 1, i + 1))
                const n = countOn(day)
                return (
                  <button
                    key={day}
                    className={`moon-day${n ? ' has-moon' : ''}${day === today ? ' is-today' : ''}${fertile(day) ? ' is-fertile' : ''}`}
                    disabled={day > today}
                    onClick={() => (n ? setSheet({ ...list.find((x) => x.day === day), note: list.find((x) => x.day === day).note ?? '' }) : openNew(day))}
                    aria-label={`${niceDay(day)}${n ? `,${n} 个月亮` : ''}`}
                  >
                    <span>{i + 1}</span>
                    {n > 0 && (
                      <span className="moon-day-mark">
                        <MoonIcon size={12} filled />
                        {n > 1 && <small>{n}</small>}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            {periods.length > 0 && (
              <p className="moon-legend">
                <span className="moon-legend-line" aria-hidden="true" />
                容易怀孕的日子(大约)
              </p>
            )}

            {/* 最近的 */}
            {list.length > 0 && (
              <ul className="moon-list">
                {list.slice(0, 12).map((x) => (
                  <li key={x.id} data-vanish={`moon-${x.id}`}>
                    <button className="moon-row" onClick={() => setSheet({ ...x, note: x.note ?? '' })}>
                      <span className="moon-row-icon">
                        <MoonIcon size={18} filled />
                      </span>
                      <span className="moon-row-main">
                        <span className="moon-row-day">{niceDay(x.day)}</span>
                        <span className="moon-row-meta">
                          {[label(SLOTS, x.slot), label(PROTECTIONS, x.protection), x.note].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {x.rating && (
                        <span className="moon-row-rating" aria-label={`${x.rating} 个月亮`}>
                          {Array.from({ length: x.rating }, (_, k) => (
                            <MoonIcon key={k} size={11} filled />
                          ))}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {list.length === 0 && !error && (
              <div className="moon-empty">
                <MoonIcon size={36} />
                <p>还没有月亮</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* 打开先盖一层:点一下才看得到 */}
      {!revealed && (
        <button className="moon-veil" onClick={() => setRevealed(true)} aria-label="打开">
          <MoonIcon size={34} />
          <span>点一下打开</span>
        </button>
      )}

      {error && <p className="moon-error">{error}</p>}

      {revealed && (
        <button className="fab" onClick={() => openNew()} aria-label="记一个月亮">
          <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 2v12M2 8h12" />
          </svg>
        </button>
      )}

      {sheet && (
        <Sheet title={sheet.id ? '改一下' : '记一个月亮'} onClose={() => setSheet(null)}>
          <div className="moon-form">
            <label className="moon-field">
              <span>哪一天</span>
              <input type="date" className="sheet-input" max={today} value={sheet.day} onChange={(e) => setSheet({ ...sheet, day: e.target.value })} />
            </label>

            <p className="moon-form-label">大概什么时候</p>
            <div className="segmented moon-seg" role="radiogroup" aria-label="时段">
              {SLOTS.map((s) => (
                <button key={s.value} type="button" role="radio" aria-checked={sheet.slot === s.value} className={`segment${sheet.slot === s.value ? ' is-on' : ''}`} onClick={() => setSheet({ ...sheet, slot: sheet.slot === s.value ? null : s.value })}>
                  {s.label}
                </button>
              ))}
            </div>

            <p className="moon-form-label">保护</p>
            <div className="segmented moon-seg" role="radiogroup" aria-label="保护">
              {PROTECTIONS.map((p) => (
                <button key={p.value} type="button" role="radio" aria-checked={sheet.protection === p.value} className={`segment${sheet.protection === p.value ? ' is-on' : ''}`} onClick={() => setSheet({ ...sheet, protection: sheet.protection === p.value ? null : p.value })}>
                  {p.label}
                </button>
              ))}
            </div>
            {sheet.protection === 'none' && fertile(sheet.day) && (
              <p className="moon-warn" role="status">
                这天可能是容易怀孕的日子。只是照平均周期推的大概,不准的时候很多,不确定的话可以买验孕棒看看。
              </p>
            )}

            <p className="moon-form-label">几个月亮</p>
            <div className="moon-rating" role="radiogroup" aria-label="几个月亮">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={sheet.rating === n} aria-label={`${n} 个`} className={`moon-rate${sheet.rating >= n ? ' is-on' : ''}`} onClick={() => setSheet({ ...sheet, rating: sheet.rating === n ? null : n })}>
                  <MoonIcon size={26} filled={sheet.rating >= n} />
                </button>
              ))}
            </div>

            <label className="moon-field">
              <span>备注</span>
              <input className="sheet-input" value={sheet.note} onChange={(e) => setSheet({ ...sheet, note: e.target.value })} maxLength={200} placeholder="选填" />
            </label>

            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary moon-full" disabled={!sheet.day} onClick={save}>
              {sheet.id ? '保存' : '记下来'}
            </button>
            {sheet.id && (
              <button className="moon-delete" onClick={remove}>
                {sheet.confirm ? '再点一次,确定删除' : '删除'}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Moon
