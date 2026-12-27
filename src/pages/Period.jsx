import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { haptic } from '../lib/haptic'
import { vanish } from '../lib/vanish'
import { parseDate, shiftMonth, toDateStr, todayStr } from '../lib/dates'
import { FLOWS, SYMPTOMS, careTip, cycleHistory, dayKind, periodSummary } from '../lib/periods'
import { useMissYou } from '../lib/missYou'
import { useCountUp } from '../lib/motion'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import { Icon } from '../components/Graphics'
import './Period.css'

// "11 月 29 日" / 跨年的写 "2027 年 1 月 3 日"
function dayLabel(str) {
  const d = parseDate(str)
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()} 年 `
  return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日`
}
const shortDay = (str) => `${Number(str.slice(5, 7))}/${Number(str.slice(8))}`

// 周期圆环:一圈 = 一个周期,红色那段 = 经期那几天,白点 = 今天在周期的哪里
const SIZE = 220
const STROKE = 18
const R = (SIZE - STROKE) / 2
const C = 2 * Math.PI * R
function CycleRing({ summary, children }) {
  const T = summary.avgCycle
  const periodLen = summary.current ? Math.max(summary.current.day, summary.avgLength) : summary.avgLength
  const arc = (Math.min(periodLen, T) / T) * C
  const day = summary.cycleDay ? Math.min(summary.cycleDay, T) : null
  const angle = day ? ((day - 0.5) / T) * 2 * Math.PI : 0
  return (
    <div className="period-ring">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--period-soft)" strokeWidth={STROKE} />
        {summary.cycleDay && (
          <circle
            className="period-ring-arc"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke="var(--period)"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${arc} ${C}`}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        )}
        {day && <circle className="period-ring-today" cx={SIZE / 2 + R * Math.sin(angle)} cy={SIZE / 2 - R * Math.cos(angle)} r={12} />}
      </svg>
      <div className="period-ring-center">{children}</div>
    </div>
  )
}

// 经期只留在内存,不写进手机
const PRIVATE = { memoryOnly: true }

// 经期:记哪天来、哪天结束,每天的量和感觉;算出平均周期,预测下次。
// 只有自己看得到(supabase/periods.sql 的规则);对方只看得到"今天、勾了让 ta 知道"的那一天
function Period() {
  const { user, partner, partnerName } = useProfile()
  const today = todayStr()
  const [periods, setPeriods] = useCachedState('page:periods', null, PRIVATE) // null = 还在拿
  const [logs, setLogs] = useCachedState('page:periodLogs', [], PRIVATE)
  const [loadError, setLoadError] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [sheet, setSheet] = useState(null) // { kind: 'log', day, flow, symptoms, share } | { kind: 'period', period?, start, end }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // 让对方看到:我的三个开关;对方的开关和 ta 分享给我的(supabase/period_sharing.sql)
  const [sharing, setSharing] = useCachedState('page:periodSharing', null, PRIVATE) // null = 还没跑 SQL / 还没拿到
  const [theirs, setTheirs] = useCachedState('page:periodTheirs', null, PRIVATE) // { share, periods, logs };null = 对方没设置过分享
  const [view, setView] = useState(null) // 'mine' | 'theirs';null = 自动(自己没记录、对方有分享 → 看对方的)

  async function loadSharing() {
    const safe = (q) => Promise.resolve(q).catch(() => ({ error: true }))
    const [mine, share, ps, ls] = await Promise.all([
      safe(supabase.from('period_sharing').select('*').maybeSingle()),
      safe(supabase.rpc('partner_period_sharing')),
      safe(supabase.rpc('partner_periods')),
      safe(supabase.rpc('partner_period_logs')),
    ])
    if (mine.error) return setSharing(null)
    // 还没设置过 = 全开(isSet: false 时,上面会提示"ta 现在看得到")
    setSharing(mine.data ? { ...mine.data, isSet: true } : { share_status: true, share_calendar: true, share_logs: true, isSet: false })
    const row = Array.isArray(share.data) ? share.data[0] : share.data
    const periods = ps.data ?? []
    // 对方有分享的经期才看;或对方自己把"第几天""月历"都关了 → 写"还没打开分享"
    const closed = row?.is_set && !row.share_status && !row.share_calendar
    setTheirs(row && (periods.length > 0 || closed) ? { share: row, periods, logs: ls.data ?? [] } : null)
  }

  // "知道了":把现在的开关存起来,算设置过了,提示就不再出现
  async function confirmSharing() {
    haptic()
    const { error } = await supabase
      .from('period_sharing')
      .upsert({ user_id: user.id, share_status: sharing.share_status, share_calendar: sharing.share_calendar, share_logs: sharing.share_logs, updated_at: new Date().toISOString() })
    if (error) return setError(error.message)
    setSharing({ ...sharing, isSet: true })
  }

  async function toggleShare(key) {
    haptic()
    const next = { ...sharing, [key]: !sharing[key], isSet: true }
    setSharing(next)
    const { error } = await supabase
      .from('period_sharing')
      .upsert({ user_id: user.id, share_status: next.share_status, share_calendar: next.share_calendar, share_logs: next.share_logs, updated_at: new Date().toISOString() })
    if (error) {
      setSharing(sharing)
      setError(error.message)
    }
  }

  async function load() {
    loadSharing()
    const [p, l] = await Promise.all([
      supabase.from('periods').select('*').order('start_on', { ascending: true }),
      supabase.from('period_logs').select('*'),
    ])
    if (p.error || l.error) {
      setLoadError('还没设置好:要先在 Supabase 运行 supabase/periods.sql')
      return
    }
    setLoadError('')
    setPeriods(p.data)
    setLogs(l.data)
  }
  useRealtime('periods', ['periods', 'period_logs', 'period_sharing'], load)

  const list = periods ?? []
  const summary = periodSummary(list, today)
  const history = cycleHistory(list, summary)
  const logOf = (day) => logs.find((l) => l.day === day)
  const other = partnerName ?? 'ta'

  // 圆环中间的大数字:打开页面时从 0 数上去
  const big = summary.current ? summary.current.day : summary.late || (summary.daysToNext ?? 0)
  const bigRef = useCountUp(periods ? big : 0)

  // ---- 动作 ----
  function openLog(day) {
    const log = logOf(day)
    setError('')
    setSheet({ kind: 'log', day, flow: log?.flow ?? null, symptoms: log?.symptoms ?? [], share: log?.share ?? true })
  }

  async function startToday() {
    haptic()
    const { error } = await supabase.from('periods').insert({ start_on: today })
    if (error) return setLoadError(error.message)
    await load()
    openLog(today)
  }

  async function endToday() {
    haptic()
    const { error } = await supabase.from('periods').update({ end_on: today }).eq('id', summary.current.period.id)
    if (error) return setLoadError(error.message)
    load()
  }

  async function saveLog() {
    if (busy) return
    setBusy(true)
    const { day, flow, symptoms, share } = sheet
    const { error } = await supabase
      .from('period_logs')
      .upsert({ day, flow, symptoms, share, updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' })
    setBusy(false)
    if (error) return setError(error.message)
    haptic()
    setSheet(null)
    load()
  }

  async function savePeriod() {
    const { period, start, end } = sheet
    if (busy || !start || (end && end < start)) return
    setBusy(true)
    const fields = { start_on: start, end_on: end || null }
    const { error } = period
      ? await supabase.from('periods').update(fields).eq('id', period.id)
      : await supabase.from('periods').insert(fields)
    setBusy(false)
    if (error) return setError(error.code === '23505' ? '那天已经记过了' : error.message)
    setSheet(null)
    load()
  }

  // 删除要点两次:第一次按钮变成"再点一次",防止手滑
  async function deletePeriod() {
    if (!sheet.confirm) return setSheet({ ...sheet, confirm: true })
    const { period } = sheet
    const { error } = await supabase.from('periods').delete().eq('id', period.id)
    if (error) return setError(error.message)
    // 那几天记的量和感觉也一起删掉(不然月历上还留着小点、对方首页还可能看到)
    await supabase.from('period_logs').delete().gte('day', period.start_on).lte('day', period.end_on ?? today)
    setSheet(null)
    await vanish(`period-${period.id}`, () => setPeriods((all) => all.filter((p) => p.id !== period.id)))
    setLogs((all) => all.filter((l) => l.day < period.start_on || l.day > (period.end_on ?? today)))
  }

  // 改 / 删现在这一次(按错了也从这里删)
  function editCurrent() {
    const period = summary.current.period
    setError('')
    setSheet({ kind: 'period', period, start: period.start_on, end: period.end_on ?? '' })
  }

  // ---- 月历 ----
  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const blanks = new Date(y, m - 1, 1).getDay()

  // 看谁的:自己没有记录、对方设置过分享 → 默认看对方的;两个人都有 → 上面可以切换
  const showTheirs = view ? view === 'theirs' : periods !== null && list.length === 0 && Boolean(theirs)
  const canSwitch = periods !== null && list.length > 0 && Boolean(theirs)

  if (showTheirs && theirs) {
    return (
      <div className="period-page">
        <TopNav title={`${other}的经期`} back />
        {canSwitch && <PeriodSwitch view="theirs" other={other} onChange={setView} />}
        <PartnerPeriod other={other} data={theirs} today={today} />
      </div>
    )
  }

  return (
    <div className="period-page">
      <TopNav title="经期" back />
      {canSwitch && <PeriodSwitch view="mine" other={other} onChange={setView} />}
      {loadError && <p className="period-error">{loadError}</p>}
      {/* 默认是开着的:第一次一定让她知道对方看得到,可以马上关 */}
      {partner && sharing && !sharing.isSet && list.length > 0 && (
        <div className="period-notice" role="status">
          <p>{other}现在看得到你的经期(第几天、月历、每天的感觉)</p>
          <div className="period-notice-actions">
            <button type="button" className="period-notice-btn" onClick={() => setSheet({ kind: 'share' })}>
              改一下
            </button>
            <button type="button" className="period-notice-btn is-ok" onClick={confirmSharing}>
              知道了
            </button>
          </div>
        </div>
      )}

      {/* 最上面:周期圆环 + 中间的大数字 */}
      <CycleRing summary={summary}>
        {periods === null && !loadError ? (
          <span className="skeleton period-big-skeleton" aria-hidden="true" />
        ) : summary.current ? (
          <>
            <span className="period-ring-label">经期</span>
            <span className="period-big">
              <span className="period-big-unit">第</span>
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
            <span className="period-ring-sub">{summary.current.left > 0 ? `大约还有 ${summary.current.left} 天` : '差不多结束了'}</span>
          </>
        ) : summary.late ? (
          <>
            <span className="period-ring-label">推迟了</span>
            <span className="period-big">
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
          </>
        ) : summary.nextStart ? (
          <>
            <span className="period-ring-label">距离下次</span>
            <span className="period-big">
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
            <span className="period-ring-sub">大约 {dayLabel(summary.nextStart)}</span>
          </>
        ) : (
          <span className="period-ring-label">还没有记录</span>
        )}
      </CycleRing>

      {periods !== null && (
        <div className="period-actions">
          {summary.current ? (
            <>
              <button className="period-primary" onClick={() => openLog(today)}>
                记一下今天
              </button>
              <button className="period-secondary" onClick={endToday}>
                结束了
              </button>
              {/* 按错了、日子记错了:改这一次的日子,或整个删掉 */}
              <button className="period-fix" onClick={editCurrent}>
                {summary.current.day === 1 ? '按错了?' : '改一下这一次'}
              </button>
            </>
          ) : (
            <>
              <button className="period-primary" onClick={startToday}>
                今天来了
              </button>
              <button className="period-secondary" onClick={() => setSheet({ kind: 'period', start: '', end: '' })}>
                补记以前的
              </button>
            </>
          )}
          {partner && sharing && list.length > 0 && (
            <button className="period-fix" onClick={() => setSheet({ kind: 'share' })}>
              {sharing.share_status || sharing.share_calendar || sharing.share_logs ? `${other}看得到 ›` : `让${other}看到 ›`}
            </button>
          )}
        </div>
      )}

      {/* 三个小数字 */}
      {list.length > 0 && (
        <div className="period-stats">
          <div className="period-stat">
            <span className="period-stat-label">平均周期</span>
            <span className="period-stat-value">{summary.hasHistory ? `${summary.avgCycle} 天` : '—'}</span>
          </div>
          <div className="period-stat">
            <span className="period-stat-label">平均经期</span>
            <span className="period-stat-value">{summary.avgLength} 天</span>
          </div>
          <div className="period-stat">
            <span className="period-stat-label">下次大约</span>
            <span className="period-stat-value">{summary.nextStart ? shortDay(summary.nextStart) : '—'}</span>
          </div>
        </div>
      )}

      {/* 月历:实心 = 来了,虚线 = 预测,小点 = 那天记了感觉;点一天记那天 */}
      <div className="period-month">
        <span className="period-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>
      <div className="period-cal">
        {'日一二三四五六'.split('').map((w) => (
          <span key={w} className="period-weekday">
            {w}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = toDateStr(new Date(y, m - 1, i + 1))
          const kind = dayKind(day, list, summary, today)
          const log = logOf(day)
          const future = day > today
          return (
            <button
              key={day}
              className={`period-day${kind ? ` is-${kind}` : ''}${day === today ? ' is-today' : ''}`}
              disabled={future}
              onClick={() => openLog(day)}
              aria-label={`${dayLabel(day)}${kind === 'period' ? ' 经期' : kind === 'predicted' ? ' 预测' : ''}`}
            >
              {i + 1}
              {log && (log.symptoms.length > 0 || log.flow) && <span className="period-day-dot" />}
            </button>
          )
        })}
      </div>

      {/* 以前的周期 */}
      {history.length > 0 && (
        <>
          <h2 className="period-section">以前的周期</h2>
          <ul className="period-history">
            {history.map((c) => (
              <li key={c.period.id} data-vanish={`period-${c.period.id}`}>
                <button
                  className="period-history-row"
                  onClick={() => setSheet({ kind: 'period', period: c.period, start: c.period.start_on, end: c.period.end_on ?? '' })}
                >
                  <span className="period-history-date">{shortDay(c.period.start_on)}</span>
                  <span className="period-history-track">
                    <span style={{ width: `${Math.min(100, ((c.length ?? summary.avgLength) / c.cycle) * 100)}%` }} />
                  </span>
                  <span className="period-history-len">
                    {c.length ? `${c.length} 天` : '进行中'}
                    {!c.ongoing && <span className="period-muted"> · 隔 {c.cycle} 天</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* 记某一天:量、感觉、要不要让对方知道 */}
      {sheet?.kind === 'log' && (
        <Sheet title={dayLabel(sheet.day)} onClose={() => setSheet(null)}>
          <div className="period-form">
            <p className="period-form-label">量</p>
            <div className="period-flows" role="radiogroup" aria-label="量">
              {FLOWS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={sheet.flow === f.value}
                  className={`period-flow${sheet.flow === f.value ? ' is-on' : ''}`}
                  onClick={() => setSheet({ ...sheet, flow: sheet.flow === f.value ? null : f.value })}
                >
                  <span className="period-drops">
                    {Array.from({ length: f.drops }, (_, i) => (
                      <Icon key={i} name="drop" size={14} />
                    ))}
                  </span>
                  {f.label}
                </button>
              ))}
            </div>
            <p className="period-form-label">感觉</p>
            <div className="period-chips">
              {SYMPTOMS.map((s) => {
                const on = sheet.symptoms.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    className={`period-chip${on ? ' is-on' : ''}`}
                    onClick={() => setSheet({ ...sheet, symptoms: on ? sheet.symptoms.filter((x) => x !== s) : [...sheet.symptoms, s] })}
                  >
                    {s}
                  </button>
                )
              })}
            </div>
            {partner && (
              <label className="period-share">
                <span>让{other}也知道</span>
                <input type="checkbox" switch="" role="switch" checked={sheet.share} onChange={(e) => setSheet({ ...sheet, share: e.target.checked })} />
              </label>
            )}
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary period-full" disabled={busy} onClick={saveLog}>
              记好了
            </button>
          </div>
        </Sheet>
      )}

      {/* 让对方看到:三个开关(数据库照这个决定给对方什么) */}
      {sheet?.kind === 'share' && sharing && (
        <Sheet title={`让${other}看到`} onClose={() => setSheet(null)}>
          <div className="settings-group">
            {[
              { key: 'share_status', label: '经期第几天、下次大约几时' },
              { key: 'share_calendar', label: '月历', hint: '来的日子和预测的日子' },
              { key: 'share_logs', label: '每天的量和感觉', hint: '每一天记的时候还可以再选' },
            ].map((row) => (
              <div key={row.key} className="settings-row">
                <span>
                  {row.label}
                  {row.hint && <small className="period-share-hint">{row.hint}</small>}
                </span>
                <button className={`switch${sharing[row.key] ? ' is-on' : ''}`} role="switch" aria-checked={sharing[row.key]} aria-label={row.label} onClick={() => toggleShare(row.key)} />
              </div>
            ))}
          </div>
          <p className="period-share-note">全部关掉,{other}就什么都看不到。随时可以改。</p>
          {error && <p className="sheet-error">{error}</p>}
        </Sheet>
      )}

      {/* 补记 / 改一次经期的开始和结束 */}
      {sheet?.kind === 'period' && (
        <Sheet title={sheet.period ? '改一下' : '补记以前的'} onClose={() => setSheet(null)}>
          <div className="period-form">
            <label className="period-date">
              <span>开始</span>
              <input type="date" className="sheet-input" max={today} value={sheet.start} onChange={(e) => setSheet({ ...sheet, start: e.target.value })} />
            </label>
            <label className="period-date">
              <span>结束</span>
              <input type="date" className="sheet-input" min={sheet.start || undefined} max={today} value={sheet.end} onChange={(e) => setSheet({ ...sheet, end: e.target.value })} />
            </label>
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary period-full" disabled={busy || !sheet.start || (sheet.end && sheet.end < sheet.start)} onClick={savePeriod}>
              保存
            </button>
            {sheet.period && (
              <button className="period-delete" onClick={deletePeriod}>
                {sheet.confirm ? '再点一次,确定删除' : '删除这一次'}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}

// 两个人都有记录、对方也分享了:上面切换看谁的
function PeriodSwitch({ view, other, onChange }) {
  return (
    <div className="segmented period-switch" role="tablist" aria-label="看谁的">
      {[
        { value: 'mine', label: '我的' },
        { value: 'theirs', label: `${other}的` },
      ].map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={view === t.value}
          className={`segment${view === t.value ? ' is-on' : ''}`}
          onClick={() => {
            if (t.value !== view) haptic()
            onChange(t.value)
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// 对方的经期:只显示 ta 开了的部分,只能看
function PartnerPeriod({ other, data, today }) {
  const { user } = useProfile()
  const { share, periods, logs } = data
  const [month, setMonth] = useState(today.slice(0, 7))
  const missYou = useMissYou(user.id)
  const summary = periodSummary(periods, today)
  const todayLog = logs.find((l) => l.day === today)
  const tip = share.share_status || share.share_logs ? careTip(todayLog?.symptoms ?? [], summary.current?.day ?? null) : null
  const nothing = !share.share_status && !share.share_calendar && !share.share_logs
  const flowLabel = FLOWS.find((f) => f.value === todayLog?.flow)?.label

  if (nothing) {
    return (
      <div className="period-empty">
        <Icon name="drop" size={28} />
        <p>{other}还没打开分享</p>
      </div>
    )
  }

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const blanks = new Date(y, m - 1, 1).getDay()

  return (
    <>
      {share.share_status && (
        <CycleRing summary={summary}>
          {summary.current ? (
            <>
              <span className="period-ring-label">经期</span>
              <span className="period-big">
                <span className="period-big-unit">第</span>
                <span className="period-big-number">{summary.current.day}</span>
                <span className="period-big-unit">天</span>
              </span>
              <span className="period-ring-sub">{summary.current.left > 0 ? `大约还有 ${summary.current.left} 天` : '差不多结束了'}</span>
            </>
          ) : summary.late ? (
            <>
              <span className="period-ring-label">推迟了</span>
              <span className="period-big">
                <span className="period-big-number">{summary.late}</span>
                <span className="period-big-unit">天</span>
              </span>
            </>
          ) : summary.nextStart ? (
            <>
              <span className="period-ring-label">距离下次</span>
              <span className="period-big">
                <span className="period-big-number">{summary.daysToNext}</span>
                <span className="period-big-unit">天</span>
              </span>
              <span className="period-ring-sub">大约 {dayLabel(summary.nextStart)}</span>
            </>
          ) : (
            <span className="period-ring-label">还没有记录</span>
          )}
        </CycleRing>
      )}

      {todayLog && (todayLog.flow || todayLog.symptoms.length > 0) && (
        <section className="period-said">
          <h2>{other}今天说</h2>
          <div className="period-said-chips">
            {flowLabel && <span>量:{flowLabel}</span>}
            {todayLog.symptoms.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </section>
      )}

      {tip && (
        <section className="period-care">
          <Icon name="heart" size={20} />
          <p>{tip}</p>
        </section>
      )}

      {(summary.current || todayLog) && (
        <div className="period-care-actions">
          <button type="button" className="period-secondary" onClick={() => missYou.send()}>
            想你一下
          </button>
          <Link to="/notes" className="period-secondary">
            写张纸条
          </Link>
        </div>
      )}

      {share.share_calendar && (
        <>
          <div className="period-month">
            <span className="period-month-label">{month.replace('-', ' 年 ')} 月</span>
            <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </button>
            <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 3l5 5-5 5" />
              </svg>
            </button>
          </div>
          <div className="period-cal">
            {'日一二三四五六'.split('').map((w) => (
              <span key={w} className="period-weekday">
                {w}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = toDateStr(new Date(y, m - 1, i + 1))
              const kind = dayKind(day, periods, summary, today)
              return (
                <span key={day} className={`period-day${kind ? ` is-${kind}` : ''}${day === today ? ' is-today' : ''}`}>
                  {i + 1}
                </span>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

export default Period
