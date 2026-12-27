import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { monthSummary, statusColor, statusLabel } from '../lib/moods'
import { dayHeading, shiftMonth, todayStr } from '../lib/dates'
import { dayKind, periodSummary } from '../lib/periods'
import { Icon } from '../components/Graphics'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import './Moods.css'


// 心情日历:把每天的"今日状态"排成月历,一格里上下两个表情(两个人各一个)
function Moods() {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const today = todayStr()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [rows, setRows] = useCachedState('page:moods', []) // 这个月所有人的状态
  const [loadedMonth, setLoadedMonth] = useCachedState('page:moodsMonth', null) // 已经拿回来的是哪个月;和正在看的月不一样 = 还在加载,显示骨架屏
  const [picked, setPicked] = useState(today) // 点中的那一天,下面显示两个人那天写的话

  // 自己的经期(数据库只给自己的):日历上来了的日子放一颗小水滴,预测的放空心水滴。
  // 还没跑 periods.sql 时拿不到,就当作没有
  const [periods, setPeriods] = useCachedState('page:moodsPeriods', [], { memoryOnly: true })
  useEffect(() => {
    supabase
      .from('periods')
      .select('id, start_on, end_on')
      .then(({ data }) => data && setPeriods(data))
  }, [])
  const periodInfo = periodSummary(periods, today)

  useEffect(() => {
    const [y, m] = month.split('-').map(Number)
    const last = new Date(y, m, 0).getDate() // 下个月的第 0 天 = 这个月最后一天

    function load() {
      supabase
        .from('daily_status')
        .select('user_id, day, mood, note')
        .gte('day', `${month}-01`)
        .lte('day', `${month}-${String(last).padStart(2, '0')}`)
        .then(({ data }) => {
          // 拿不到就留着这个月原本有的
          setRows((old) => data ?? old.filter((r) => r.day.startsWith(month)))
          setLoadedMonth(month)
        })
    }
    load()

    // 实时同步:对方今天一选,日历上马上出现
    const channel = supabase
      .channel('mood_calendar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_status' }, load)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [month])

  // 上下的顺序和首页一样:LEFT_USER_ID 那个人永远在上面
  const people = [
    { id: user.id, name: displayName, avatarUrl: profile.avatar_url },
    partner && { id: partner.id, name: partnerName, avatarUrl: partner.avatar_url },
  ].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) people.reverse()

  const loading = loadedMonth !== month

  // 查某人某天的状态
  const statusOf = (day, userId) => rows.find((row) => row.day === day && row.user_id === userId)

  // 月历的格子:前面先空几格,让 1 号落在正确的星期几
  const [y, m] = month.split('-').map(Number)
  const blanks = new Date(y, m - 1, 1).getDay()
  const daysInMonth = new Date(y, m, 0).getDate()
  const days = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)

  // 这个月的总结:每个人每个状态几天、两个人同一天同一个状态的日子
  const summary = monthSummary(rows, people.map((p) => p.id))
  const shortDay = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`

  function changeMonth(delta) {
    const next = shiftMonth(month, delta)
    setMonth(next)
    // 回到这个月就选今天,其他月份先不选
    setPicked(next === thisMonth ? today : null)
  }

  const pickedHasData = picked && people.some((p) => statusOf(picked, p.id))

  return (
    <div className="mood-page">
      <TopNav title="状态日历" backTo="/" />

      <div className="mood-month">
        <span className="mood-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="mood-month-arrow" onClick={() => changeMonth(-1)} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="mood-month-arrow" onClick={() => changeMonth(1)} disabled={month === thisMonth} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>

      <div className="mood-grid">
        {'日一二三四五六'.split('').map((w) => (
          <span key={w} className="mood-weekday">
            {w}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {days.map((day) => {
          const moods = people.map((p) => statusOf(day, p.id)?.mood)
          // 两个人选了一样的心情:这格淡粉底,小彩蛋
          const same = moods.length === 2 && moods[0] && moods[0] === moods[1]
          const isFuture = day > today
          const period = periods.length ? dayKind(day, periods, periodInfo, today) : null
          return (
            <button
              key={day}
              className={`mood-cell status-cell${same ? ' is-same' : ''}${day === today ? ' is-today' : ''}${day === picked ? ' is-picked' : ''}${!loading && moods[0] ? ' has-data' : ''}`}
              disabled={isFuture}
              onClick={() => setPicked(day)}
              aria-label={`${dayHeading(day)} ${moods.map((v) => statusLabel(v) ?? '没选').join('、')}`}
            >
              {/* 一格上下两半:上面是 people[0]、下面是 people[1],颜色 = 那天的状态 */}
              {moods.map((v, i) => (
                <span
                  key={i}
                  className={`status-half${loading ? ' skeleton' : ''}`}
                  style={!loading && v ? { background: statusColor(v) } : undefined}
                  aria-hidden="true"
                />
              ))}
              <span className="mood-cell-date">{Number(day.slice(8))}</span>
              {period && (
                <span className={`status-period is-${period}`} aria-label={period === 'period' ? '经期' : '预测的经期'}>
                  <Icon name="drop" size={11} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* 点中的那一天:两个人那天在做什么和那句话 */}
      {picked && (
        <section className="mood-detail">
          <h2 className="mood-detail-title">{picked === today ? '今天' : dayHeading(picked)}</h2>
          {loading ? (
            <SkeletonRows count={people.length} height={40} lead={32} className="mood-detail-skeleton" />
          ) : pickedHasData ? (
            people.map((p) => {
              const status = statusOf(picked, p.id)
              const label = statusLabel(status?.mood)
              return (
                <div key={p.id} className="mood-detail-row">
                  <span className="status-bar" style={{ background: status ? statusColor(status.mood) : 'var(--surface-strong)' }} aria-hidden="true" />
                  <Avatar url={p.avatarUrl} name={p.name} size={32} />
                  <span className="mood-detail-text">
                    <span className="mood-detail-mood">
                      {label ?? '没选'}
                    </span>
                    {status?.note && <span className="mood-detail-note">{status.note}</span>}
                  </span>
                </div>
              )
            })
          ) : (
            <p className="mood-detail-empty">这天没有记录</p>
          )}
        </section>
      )}

      {/* 这个月的我们:一句总结、每个人一条彩色比例条、同一天同一个状态的小彩蛋 */}
      {!loading && rows.length > 0 && (
        <section className="status-summary">
          <h2 className="status-summary-title">这个月的我们</h2>
          {people.length === 2 && (
            <p className="status-headline">
              {summary.together ? (
                <>
                  一起「{summary.together.label}」了 <strong className="status-num" style={{ color: statusColor(summary.together.value) }}>{summary.together.count}</strong> 天
                </>
              ) : (
                '这个月还没有一样的状态'
              )}
            </p>
          )}
          {people.map((p) => {
            const list = summary.perPerson[p.id] ?? []
            const days = list.reduce((n, x) => n + x.count, 0)
            return (
              <div key={p.id} className="status-person">
                <span className="status-person-head">
                  <Avatar url={p.avatarUrl} name={p.name} size={24} />
                  <span className="status-person-name">{p.name}</span>
                  <span className="status-person-days">记了 {days} 天</span>
                </span>
                {days > 0 && (
                  <>
                    <span className="status-ratio" aria-hidden="true">
                      {list.map((x) => (
                        <span key={x.value} style={{ flex: x.count, background: x.color }} />
                      ))}
                    </span>
                    <span className="status-legend">
                      {list.map((x) => (
                        <span key={x.value}>
                          <span className="status-swatch" style={{ background: x.color }} aria-hidden="true" />
                          {x.label} {x.count}
                        </span>
                      ))}
                    </span>
                  </>
                )}
              </div>
            )
          })}
          {summary.sameDays.length > 0 && (
            <div className="status-same">
              <span className="status-same-label">同一天、同一个状态</span>
              <span className="status-same-days">{summary.sameDays.map((d) => `${shortDay(d.day)}「${d.label}」`).join(' · ')}</span>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

export default Moods
