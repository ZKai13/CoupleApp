import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { PARTS, partsLabel } from '../lib/workouts'
import { dayHeading, toDateStr, todayStr } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
// 月份切换、月历格子沿用心情日历的样式
import './Moods.css'
import './Fitness.css'

// "2026-10" 往前/往后挪几个月
function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// 这个礼拜一的日期(礼拜一算一周的开始)
function weekStart() {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return toDateStr(d)
}

// 健身:每天打卡练了什么,排成月历;对方可以在打卡下面加油
function Fitness() {
  const { user, profile, partner, displayName, partnerName, getProfile } = useProfile()
  const today = todayStr()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [rows, setRows] = useState([]) // 这个月两个人的打卡(带着加油)
  const [weekRows, setWeekRows] = useState([]) // 这个礼拜的打卡,只用来数"这周练了几天"
  const [loadedMonth, setLoadedMonth] = useState(null) // 已经拿回来的是哪个月;和正在看的月不一样 = 还在加载
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(today) // 点中的那一天

  // 打卡面板:editing = { day, workout }(workout 是那天已经有的打卡,没有就是 undefined);null = 面板没开
  const [editing, setEditing] = useState(null)
  const [parts, setParts] = useState([])
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [formError, setFormError] = useState('')

  // 给对方加油时写的那句话
  const [cheerText, setCheerText] = useState('')
  const [cheering, setCheering] = useState(false)

  async function load() {
    const [y, m] = month.split('-').map(Number)
    const last = new Date(y, m, 0).getDate() // 下个月的第 0 天 = 这个月最后一天
    const [monthRes, weekRes] = await Promise.all([
      supabase
        .from('workouts')
        .select('*, workout_cheers(*)')
        .gte('day', `${month}-01`)
        .lte('day', `${month}-${String(last).padStart(2, '0')}`),
      supabase.from('workouts').select('user_id, day').gte('day', weekStart()),
    ])
    if (monthRes.error) setError(monthRes.error.message)
    else {
      setError('')
      setRows(monthRes.data)
    }
    setWeekRows(weekRes.data ?? [])
    setLoadedMonth(month)
  }

  useEffect(() => {
    load()

    // 实时同步:对方一打卡、一加油,这边马上出现
    const channel = supabase
      .channel('fitness_page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workouts' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workout_cheers' }, load)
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
  const workoutOf = (day, userId) => rows.find((row) => row.day === day && row.user_id === userId)

  // 月历的格子:前面先空几格,让 1 号落在正确的星期几
  const [y, m] = month.split('-').map(Number)
  const blanks = new Date(y, m - 1, 1).getDay()
  const daysInMonth = new Date(y, m, 0).getDate()
  const days = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)

  function changeMonth(delta) {
    const next = shiftMonth(month, delta)
    setMonth(next)
    // 回到这个月就选今天,其他月份先不选
    setPicked(next === thisMonth ? today : null)
    setCheerText('')
  }

  function openSheet(day) {
    const workout = workoutOf(day, user.id)
    setEditing({ day, workout })
    setParts(workout?.parts ?? [])
    setNote(workout?.note ?? '')
    setConfirmDelete(false)
    setFormError('')
  }

  function togglePart(value) {
    setParts(parts.includes(value) ? parts.filter((p) => p !== value) : [...parts, value])
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setFormError('')

    // upsert = 那天还没打卡就新增,已经有了就修改(一个人一天只有一条)
    const { error } = await supabase
      .from('workouts')
      .upsert({ user_id: user.id, day: editing.day, parts, note: note.trim() || null }, { onConflict: 'user_id,day' })

    setSaving(false)
    if (error) setFormError(error.message)
    else {
      setEditing(null)
      load()
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const { error } = await supabase.from('workouts').delete().eq('id', editing.workout.id)
    if (error) setFormError(error.message)
    else {
      setEditing(null)
      load()
    }
  }

  // 加油:没写字就是拍拍手 👏
  async function cheer(workoutId, text) {
    setCheering(true)
    const { error } = await supabase.from('workout_cheers').insert({ workout_id: workoutId, message: text.trim() || null })
    setCheering(false)
    if (error) setError(error.message)
    else {
      setCheerText('')
      load()
    }
  }

  // 点中那天,一个人的那一块:练了什么、那句话、收到的加油;对方的打卡下面可以加油
  function renderPerson(p) {
    const workout = workoutOf(picked, p.id)
    const isMe = p.id === user.id
    const cheers = [...(workout?.workout_cheers ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))

    return (
      <div key={p.id} className="fit-person">
        <div className="mood-detail-row">
          <Avatar url={p.avatarUrl} name={p.name} size={32} />
          <span className="mood-detail-text">
            <span className={`mood-detail-mood${workout ? '' : ' fit-muted'}`}>
              {workout ? `💪 ${partsLabel(workout.parts)}` : picked === today ? '还没练' : '休息'}
            </span>
            {workout?.note && <span className="mood-detail-note">{workout.note}</span>}
          </span>
          {isMe && (
            <button className="fit-edit" onClick={() => openSheet(picked)}>
              {workout ? '改一下' : '打卡'}
            </button>
          )}
        </div>

        {cheers.length > 0 && (
          <ul className="fit-cheers">
            {cheers.map((c) => {
              const from = getProfile(c.from_user)
              return (
                <li key={c.id} className="fit-cheer">
                  <Avatar url={from?.avatar_url} name={from?.name} size={20} />
                  <span>{c.message ?? '👏'}</span>
                </li>
              )
            })}
          </ul>
        )}

        {workout && !isMe && (
          <form
            className="fit-cheer-form"
            onSubmit={(e) => {
              e.preventDefault()
              cheer(workout.id, cheerText)
            }}
          >
            <button type="button" className="fit-clap" disabled={cheering} onClick={() => cheer(workout.id, '')} aria-label="拍拍手">
              👏
            </button>
            <input
              className="sheet-input fit-cheer-input"
              value={cheerText}
              maxLength={60}
              placeholder="说一句加油的话"
              aria-label="加油的话"
              onChange={(e) => setCheerText(e.target.value)}
            />
            <button className="sheet-primary fit-cheer-send" type="submit" disabled={!cheerText.trim() || cheering}>
              送出
            </button>
          </form>
        )}
      </div>
    )
  }

  // 这个月每个人练了几天;看的是这个月才多一句"这周几天"
  function statsOf(userId) {
    const monthDays = rows.filter((row) => row.user_id === userId).length
    const label = month === thisMonth ? '这个月' : `${m} 月`
    const week = weekRows.filter((row) => row.user_id === userId).length
    return month === thisMonth ? `${label}练了 ${monthDays} 天 · 这周 ${week} 天` : `${label}练了 ${monthDays} 天`
  }

  return (
    <div className="mood-page">
      <TopNav title="健身" backTo="/more" />

      <button className="fab" onClick={() => openSheet(today)} aria-label="今天打卡">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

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

      {error && <p className="fit-error" role="alert">出错了:{error}</p>}

      {/* 月历:每格上下两个位置,练了的人是 💪;两个人同一天都练了,这格淡粉底 */}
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
          const trained = people.map((p) => workoutOf(day, p.id))
          const both = trained.length === 2 && trained.every(Boolean)
          return (
            <button
              key={day}
              className={`mood-cell${both ? ' is-same' : ''}${day === today ? ' is-today' : ''}${day === picked ? ' is-picked' : ''}`}
              disabled={day > today}
              onClick={() => {
                setPicked(day)
                setCheerText('')
              }}
              aria-label={`${dayHeading(day)} ${people.map((p, i) => `${p.name}${trained[i] ? '练了' : '没练'}`).join('、')}`}
            >
              <span className="mood-cell-date">{Number(day.slice(8))}</span>
              {trained.map((w, i) =>
                loading ? (
                  <span key={i} className="mood-cell-emoji" aria-hidden="true">
                    <span className="skeleton mood-emoji-skeleton" />
                  </span>
                ) : (
                  <span key={i} className={`mood-cell-emoji${w ? '' : ' is-empty'}`}>
                    {w ? '💪' : '·'}
                  </span>
                ),
              )}
            </button>
          )
        })}
      </div>

      {/* 点中的那一天:两个人练了什么 + 加油 */}
      {picked && (
        <section className="mood-detail">
          <h2 className="mood-detail-title">{picked === today ? '今天' : dayHeading(picked)}</h2>
          {loading ? (
            <SkeletonRows count={people.length} height={40} lead={32} className="mood-detail-skeleton" />
          ) : (
            people.map(renderPerson)
          )}
        </section>
      )}

      {/* 每个人这个月练了几天 */}
      {!loading && (
        <section className="mood-stats">
          {people.map((p) => (
            <div key={p.id} className="mood-stats-row">
              <Avatar url={p.avatarUrl} name={p.name} size={24} />
              <span className="mood-stats-chip">{statsOf(p.id)}</span>
            </div>
          ))}
        </section>
      )}

      {/* 打卡面板:选练了哪些部位 + 一句话 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setEditing(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="打卡" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">{editing.day === today ? '今天' : dayHeading(editing.day)} 练了什么</h2>
                <button className="sheet-close" onClick={() => setEditing(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <form className="fit-form" onSubmit={save}>
                <div className="fit-parts" role="group" aria-label="练了哪些部位">
                  {PARTS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      role="checkbox"
                      aria-checked={parts.includes(p.value)}
                      className={`fit-part${parts.includes(p.value) ? ' is-on' : ''}`}
                      onClick={() => togglePart(p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <input
                  className="sheet-input"
                  value={note}
                  maxLength={60}
                  placeholder="想说点什么?(选填)比如:深蹲破纪录了"
                  aria-label="一句话"
                  onChange={(e) => setNote(e.target.value)}
                />

                {formError && <p className="sheet-error" role="alert">{formError}</p>}

                <button className="sheet-primary" type="submit" disabled={parts.length === 0 || saving}>
                  {saving ? '保存中...' : editing.workout ? '保存' : '打卡 💪'}
                </button>
                {editing.workout && (
                  <button type="button" className="fit-delete" onClick={remove}>
                    {confirmDelete ? '再点一次,确定删除' : '删掉这天的打卡'}
                  </button>
                )}
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Fitness
