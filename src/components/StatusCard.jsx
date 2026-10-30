import { Fragment, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { MOODS, getMood } from '../lib/moods'
import { partsLabel } from '../lib/workouts'
import Avatar from './Avatar'
import { Icon, Moon } from './Graphics'
import './StatusCard.css'

// 今天的日期,格式 2026-10-26(按手机的本地时间算,所以马来西亚的午夜才会换新的一天)
function todayStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 首页上的"今天"卡片:两个人并排,各自今天选的表情和一句话(点自己那一边来选),
// 最下面一行是今天练了什么(点了去健身页)
// week(首页传进来):{ days: 最近 5 天的日期, rows: 那几天两个人的心情 }。有的话,每个人下面多一排小月亮
function StatusCard({ week }) {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const [rows, setRows] = useState(null) // 今天所有人的状态;null = 还在加载
  const [workouts, setWorkouts] = useState(null) // 今天的健身打卡(带着几次加油);null = 还在加载
  const [open, setOpen] = useState(false) // 选择面板开了没
  const [mood, setMood] = useState(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    function load() {
      const day = todayStr()
      supabase
        .from('daily_status')
        .select('user_id, mood, note')
        .eq('day', day)
        .then(({ data }) => setRows(data ?? []))
      supabase
        .from('workouts')
        .select('user_id, parts, workout_cheers(id)')
        .eq('day', day)
        .then(({ data }) => setWorkouts(data ?? []))
    }
    load()

    // 实时同步:对方一选、一打卡、一加油,这边马上变
    const channel = supabase
      .channel('home_status')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_status' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workouts' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workout_cheers' }, load)
      .subscribe()

    // 手机把 app 放在后台过了午夜,回来时要换成新的一天(昨天的状态不算今天)
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)

    // 屏幕一直亮着、app 一直开着时正好过了午夜:到点自己重新读一次,换成新的一天
    let midnightTimer
    function scheduleMidnight() {
      const now = new Date()
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      // 多等 1 秒,确保已经是新的一天了
      midnightTimer = setTimeout(() => {
        load()
        scheduleMidnight()
      }, nextMidnight - now + 1000)
    }
    scheduleMidnight()

    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
      clearTimeout(midnightTimer)
    }
  }, [])

  const mine = rows?.find((row) => row.user_id === user.id)
  const theirs = rows?.find((row) => row.user_id !== user.id)

  // 点自己那一边:把今天已经选过的带进面板,没选过就是空的
  function openSheet() {
    setMood(mine?.mood ?? null)
    setNote(mine?.note ?? '')
    setError('')
    setOpen(true)
  }

  async function save(e) {
    e.preventDefault()
    if (!mood || busy) return
    setBusy(true)
    setError('')

    // upsert = 今天还没有就新增,已经有了就修改(一个人一天只有一条)
    const { error } = await supabase.from('daily_status').upsert(
      { user_id: user.id, day: todayStr(), mood, note: note.trim() || null, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,day' },
    )

    setBusy(false)
    if (error) {
      setError(error.message)
      return
    }
    setRows((list) => [...(list ?? []).filter((row) => row.user_id !== user.id), { user_id: user.id, mood, note: note.trim() || null }])
    setOpen(false)
  }

  // 一个人的小块:头像 + 名字、表情、一句话;最下面一行是今天的健身
  function renderPerson({ id, name, avatarUrl, status, isMe }) {
    const m = getMood(status?.mood)
    const workout = workouts?.find((w) => w.user_id === id)
    const cheers = workout?.workout_cheers.length ?? 0
    const content = (
      <>
        <span className="status-who">
          <Avatar url={avatarUrl} name={name} size={24} />
          <span className="status-name">{name}</span>
        </span>
        {rows === null ? (
          <span className="status-mood" aria-hidden="true">
            <span className="skeleton status-skeleton" />
          </span>
        ) : m ? (
          <span className="status-mood">
            <Moon phase={m.phase} size={30} className="status-emoji" />
            {m.label}
          </span>
        ) : (
          <span className="status-mood is-empty">{isMe ? '点这里选' : '还没选'}</span>
        )}
        {status?.note && <span className="status-note">{status.note}</span>}
      </>
    )

    // 上半部:自己的可以点来选心情,对方的只看。下半部:点了去健身页
    return (
      <div className={`status-person${isMe ? ' is-me' : ''}`}>
        {isMe ? (
          <button className="status-main" onClick={openSheet}>
            {content}
          </button>
        ) : (
          <div className="status-main">{content}</div>
        )}
        <Link to="/fitness" className="status-gym">
          {workouts === null ? (
            <span className="skeleton status-gym-skeleton" aria-hidden="true" />
          ) : workout ? (
            <>
              <span className="status-gym-text">
                <Icon name="dumbbell" /> {partsLabel(workout.parts)}
              </span>
              {cheers > 0 && <span className="status-gym-cheers">加油 ×{cheers}</span>}
            </>
          ) : (
            <span className="status-gym-text is-empty">
              <Icon name="dumbbell" /> 还没练
            </span>
          )}
        </Link>
        {week && (
          // 最近 5 天的心情:一天一个小月亮,最右边是今天;没选的那天是一个淡淡的小点。点了去心情日历
          <Link to="/moods" className="status-week" aria-label="心情日历">
            {week.days.map((day) => {
              if (week.rows === null) return <span key={day} className="skeleton status-week-skeleton" aria-hidden="true" />
              const dayMood = getMood(week.rows.find((row) => row.day === day && row.user_id === id)?.mood)
              return dayMood ? (
                <Moon key={day} phase={dayMood.phase} size={16} label={dayMood.label} />
              ) : (
                <span key={day} className="status-week-dot" aria-hidden="true" />
              )
            })}
          </Link>
        )}
      </div>
    )
  }

  // 左右位置固定:LEFT_USER_ID 那个人永远在左边,两部手机上看到的顺序一样。
  // 没填(或对方还没出现)就保持"自己在左边"
  const people = [
    { key: 'me', id: user.id, name: displayName, avatarUrl: profile.avatar_url, status: mine, isMe: true },
    partner && { key: 'partner', id: partner.id, name: partnerName, avatarUrl: partner.avatar_url, status: theirs, isMe: false },
  ].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) people.reverse()

  return (
    <section className="home-card">
      <h2 className="home-card-title">今天</h2>
      <div className="status-row">
        {people.map((person) => (
          <Fragment key={person.key}>{renderPerson(person)}</Fragment>
        ))}
      </div>

      {open &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setOpen(false)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="今天的状态" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">今天的状态</h2>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <form onSubmit={save}>
                <div className="status-moods" role="radiogroup" aria-label="心情">
                  {MOODS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      role="radio"
                      aria-checked={mood === m.value}
                      className={`status-mood-option${mood === m.value ? ' is-on' : ''}`}
                      onClick={() => setMood(m.value)}
                    >
                      <Moon phase={m.phase} size={28} className="status-mood-icon" />
                      {m.label}
                    </button>
                  ))}
                </div>

                <input
                  className="sheet-input status-note-input"
                  placeholder="想说点什么?(选填)"
                  aria-label="一句话"
                  value={note}
                  maxLength={30}
                  onChange={(e) => setNote(e.target.value)}
                />

                {error && <p className="sheet-error" role="alert">{error}</p>}

                <button className="sheet-primary status-save" type="submit" disabled={!mood || busy}>
                  保存
                </button>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </section>
  )
}

export default StatusCard
