import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { MOODS, getMood } from '../lib/moods'
import { dayHeading, todayStr } from '../lib/dates'
import Avatar from '../components/Avatar'
import { MoodDot } from '../components/Graphics'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import './Moods.css'

// "2026-10" 往前/往后挪几个月
function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// 心情日历:把每天的"今日状态"排成月历,一格里上下两个表情(两个人各一个)
function Moods() {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const today = todayStr()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [rows, setRows] = useState([]) // 这个月所有人的状态
  const [loadedMonth, setLoadedMonth] = useState(null) // 已经拿回来的是哪个月;和正在看的月不一样 = 还在加载,显示骨架屏
  const [picked, setPicked] = useState(today) // 点中的那一天,下面显示两个人那天写的话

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
          setRows(data ?? [])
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

  // 这个月每个人选得最多的心情(从多到少,最多 3 个)
  function topMoods(userId) {
    const counts = {}
    rows.filter((row) => row.user_id === userId).forEach((row) => (counts[row.mood] = (counts[row.mood] ?? 0) + 1))
    return MOODS.filter((mood) => counts[mood.value])
      .map((mood) => ({ ...mood, count: counts[mood.value] }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
  }

  function changeMonth(delta) {
    const next = shiftMonth(month, delta)
    setMonth(next)
    // 回到这个月就选今天,其他月份先不选
    setPicked(next === thisMonth ? today : null)
  }

  const pickedHasData = picked && people.some((p) => statusOf(picked, p.id))

  return (
    <div className="mood-page">
      <TopNav title="心情日历" backTo="/" />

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
          return (
            <button
              key={day}
              className={`mood-cell${same ? ' is-same' : ''}${day === today ? ' is-today' : ''}${day === picked ? ' is-picked' : ''}`}
              disabled={isFuture}
              onClick={() => setPicked(day)}
              aria-label={`${dayHeading(day)} ${moods.map((v) => getMood(v)?.label ?? '没选').join('、')}`}
            >
              <span className="mood-cell-date">{Number(day.slice(8))}</span>
              {/* 还在加载:每个人的位置先放一个灰色小圆 */}
              {moods.map((v, i) =>
                loading ? (
                  <span key={i} className="mood-cell-emoji" aria-hidden="true">
                    <span className="skeleton mood-emoji-skeleton" />
                  </span>
                ) : (
                  <span key={i} className={`mood-cell-emoji${v ? '' : ' is-empty'}`}>
                    {v ? <MoodDot level={getMood(v)?.level} /> : '·'}
                  </span>
                ),
              )}
            </button>
          )
        })}
      </div>

      {/* 图例:小圆点越深,心情越好 */}
      <p className="mood-legend">
        心情好
        <span className="mood-legend-dots" aria-hidden="true">
          <MoodDot level={4} />
          <MoodDot level={3} />
          <MoodDot level={2} />
          <MoodDot level={1} />
        </span>
        低落
      </p>

      {/* 点中的那一天:两个人那天的心情和那句话 */}
      {picked && (
        <section className="mood-detail">
          <h2 className="mood-detail-title">{picked === today ? '今天' : dayHeading(picked)}</h2>
          {loading ? (
            <SkeletonRows count={people.length} height={40} lead={32} className="mood-detail-skeleton" />
          ) : pickedHasData ? (
            people.map((p) => {
              const status = statusOf(picked, p.id)
              const mood = getMood(status?.mood)
              return (
                <div key={p.id} className="mood-detail-row">
                  <Avatar url={p.avatarUrl} name={p.name} size={32} />
                  <span className="mood-detail-text">
                    <span className="mood-detail-mood">
                      {mood ? (
                        <>
                          <MoodDot level={mood.level} /> {mood.label}
                        </>
                      ) : (
                        '没选'
                      )}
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

      {/* 这个月的小统计:每个人选得最多的几个心情 */}
      {rows.length > 0 && (
        <section className="mood-stats">
          {people.map((p) => (
            <div key={p.id} className="mood-stats-row">
              <Avatar url={p.avatarUrl} name={p.name} size={24} />
              <span className="mood-stats-chips">
                {topMoods(p.id).map((mood) => (
                  <span key={mood.value} className="mood-stats-chip">
                    <MoodDot level={mood.level} /> {mood.label} {mood.count} 天
                  </span>
                ))}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

export default Moods
