import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { CUSTOM_MAX, STATUSES, isPreset, statusLabel } from '../lib/moods'
import { clock } from '../lib/schedule'
import { useNextUp } from '../lib/useNextUp'
import { partsLabel } from '../lib/workouts'
import { Icon } from './Graphics'
import { TodayPhoto, useTodayPhotos } from './DailyPhoto'
import './StatusCard.css'
import { agoLabel, todayStr } from '../lib/dates'
import Sheet from './Sheet'


// 首页上的"今天"卡片:两个人并排,各自今天选的表情和一句话(点自己那一边来选),
// 最下面一行是今天练了什么(点了去健身页)
function StatusCard() {
  const { user, profile, partner, displayName, partnerName, profilesLoaded } = useProfile()
  const [rows, setRows] = useCachedState('home:status', null, { daily: true }) // 今天所有人的状态;null = 还在加载
  const [workouts, setWorkouts] = useCachedState('home:gym', null, { daily: true }) // 今天的健身打卡(带着几次加油);null = 还在加载
  const [open, setOpen] = useState(false) // 选择面板开了没
  const [mood, setMood] = useState(null) // 选了哪一个:现成选项的 value,或者 'custom' = 自己写
  const [custom, setCustom] = useState('') // 自己写的那几个字
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const photos = useTodayPhotos() // 每天一张(还没运行 daily_photos.sql 时 rows 是 null,就不显示)

  const nextUp = useNextUp() // 行程:现在在做什么、或下一件

  useEffect(() => {
    function load() {
      const day = todayStr()
      supabase
        .from('daily_status')
        .select('user_id, mood, note, updated_at')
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
    // 今天已经选过:现成的就选中那一个;自己写的就选中「自己写」并把字填回去
    const current = mine?.mood ?? null
    setMood(current && !isPreset(current) ? 'custom' : current)
    setCustom(current && !isPreset(current) ? statusLabel(current) : '')
    setNote(mine?.note ?? '')
    setError('')
    setOpen(true)
  }

  // 真正要存的值:自己写的就存那几个字
  const value = mood === 'custom' ? custom.trim() : mood

  async function save(e) {
    e.preventDefault()
    if (!value || busy) return
    setBusy(true)
    setError('')

    // upsert = 今天还没有就新增,已经有了就修改(一个人一天只有一条)
    const { error } = await supabase.from('daily_status').upsert(
      { user_id: user.id, day: todayStr(), mood: value, note: note.trim() || null, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,day' },
    )

    setBusy(false)
    if (error) {
      setError(error.message)
      return
    }
    setRows((list) => [...(list ?? []).filter((row) => row.user_id !== user.id), { user_id: user.id, mood: value, note: note.trim() || null, updated_at: new Date().toISOString() }])
    setOpen(false)
  }

  // 一个人的小块:最上面是头像(有今天的一张就有一圈),再来名字 + 几分钟前、大大的"在做什么"、一句话;最下面一行是今天的健身
  function renderPerson({ id, name, avatarUrl, status, isMe, loading }) {
    // 两个人的资料还没回来:整格先放灰块(头像、名字、在做什么、健身)
    if (loading) {
      return (
        <div className="status-person" aria-hidden="true">
          <span className="skeleton status-avatar-skeleton" />
          <span className="skeleton status-name-skeleton" />
          <span className="skeleton status-skeleton" />
          <span className="skeleton status-gym-skeleton" />
        </div>
      )
    }
    const label = statusLabel(status?.mood)
    const workout = workouts?.find((w) => w.user_id === id)
    const cheers = workout?.workout_cheers.length ?? 0
    const photo = photos.rows?.find((r) => r.user_id === id) // 今天的一张
    const next = nextUp(id)
    const content = (
      <>
        <span className="status-who">
          <span className="status-name">{name}</span>
          {status?.updated_at && <span className="status-ago">{agoLabel(status.updated_at)}</span>}
        </span>
        {rows === null ? (
          <span className="status-mood" aria-hidden="true">
            <span className="skeleton status-skeleton" />
          </span>
        ) : label ? (
          // key 跟着字变:换了状态就是新的一行,淡淡地浮上来(对方刚更新,看得出来)
          <span key={label} className="status-mood is-swapping">
            {label}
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
        {/* 每天一张:头像 + 一圈(像限时动态),按下去才看照片 */}
        {photos.rows && (
          <TodayPhoto name={name} isMe={isMe} avatarUrl={avatarUrl} photo={photo} url={photo && photos.urls[photo.path]} onSaved={photos.reload} />
        )}
        {isMe ? (
          <button className="status-main" onClick={openSheet}>
            {content}
          </button>
        ) : (
          <div className="status-main">{content}</div>
        )}
        {/* 行程:正在上课就写到几点,还没开始就写几点开始;今天没有(或都结束了)就没有这一行 */}
        {next && (
          <Link to="/schedule" className={`status-next${isMe ? ' is-me' : ''}`}>
            {next === 'loading' ? (
              <span className="skeleton status-next-skeleton" aria-hidden="true" />
            ) : (
              <>
                <span className="status-next-time">{next.now ? `到 ${clock(next.end)}` : clock(next.start)}</span>
                <span className="status-next-title">{next.title}</span>
              </>
            )}
          </Link>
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
      </div>
    )
  }

  // 左右位置固定:LEFT_USER_ID 那个人永远在左边,两部手机上看到的顺序一样。
  // 没填(或对方还没出现)就保持"自己在左边"
  const people = !profilesLoaded
    ? [{ key: 'loading-a', loading: true }, { key: 'loading-b', loading: true }]
    : [
        { key: 'me', id: user.id, name: displayName, avatarUrl: profile?.avatar_url, status: mine, isMe: true },
        partner && { key: 'partner', id: partner.id, name: partnerName, avatarUrl: partner.avatar_url, status: theirs, isMe: false },
      ].filter(Boolean)
  if (profilesLoaded && partner && LEFT_USER_ID === partner.id) people.reverse()

  return (
    <section className="home-card">
      {/* 标题右边:去行程页看两个人的一天(状态日历在「更多」里) */}
      <div className="status-header">
        <h2 className="home-card-title">今天</h2>
        <Link to="/schedule" className="status-schedule-link">
          行程
          <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 1l6 6-6 6" />
          </svg>
        </Link>
      </div>
      <div className="status-row">
        {people.map((person) => (
          <Fragment key={person.key}>{renderPerson(person)}</Fragment>
        ))}
      </div>

      {open && (
        <Sheet title="今天的状态" onClose={() => setOpen(false)}>
          <form onSubmit={save}>
            {/* 7 个现成的 + 最后一个「自己写」 */}
            <div className="status-moods" role="radiogroup" aria-label="在做什么">
              {[...STATUSES, { value: 'custom', label: '自己写' }].map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={mood === m.value}
                  className={`status-mood-option${mood === m.value ? ' is-on' : ''}${m.value === 'custom' ? ' is-custom' : ''}`}
                  onClick={() => setMood(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* 选了「自己写」:多一个框,写什么首页大字就显示什么 */}
            {mood === 'custom' && (
              <input
                className="sheet-input status-note-input"
                placeholder="在做什么?"
                aria-label="自己写在做什么"
                value={custom}
                maxLength={CUSTOM_MAX}
                autoFocus
                onChange={(e) => setCustom(e.target.value)}
              />
            )}

            <input
              className="sheet-input status-note-input"
              placeholder="想说点什么?(选填)"
              aria-label="一句话"
              value={note}
              maxLength={30}
              onChange={(e) => setNote(e.target.value)}
            />

            {error && <p className="sheet-error" role="alert">{error}</p>}

            <button className="sheet-primary status-save" type="submit" disabled={!value || busy}>
              保存
            </button>
          </form>
        </Sheet>
      )}
    </section>
  )
}

export default StatusCard
