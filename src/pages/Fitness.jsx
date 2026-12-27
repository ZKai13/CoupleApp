import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { PARTS, partCounts, partsLabel, stalePart, thisWeek, weekStreak } from '../lib/workouts'
import { dayHeading, shiftMonth, toDateStr, todayStr } from '../lib/dates'
import { resizeToFit } from '../lib/image'
import { removePhotos, uploadPhoto, usePhotos } from '../lib/storage'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
// 月份切换、月历格子沿用心情日历的样式;照片格子、全屏看图沿用回忆和心愿清单
import './Moods.css'
import './Wishlist.css'
import './Memories.css'
import './Fitness.css'
import { Icon } from '../components/Graphics'
import { useQuickAction } from '../lib/quickAction'
import { vanish } from '../lib/vanish'
import Sheet from '../components/Sheet'
import SegmentPill from '../components/SegmentPill'
import { useSwapIn } from '../lib/motion'
import { haptic } from '../lib/haptic'

const MAX_PHOTOS = 4


// 健身:每天打卡练了什么,排成月历;对方可以在打卡下面加油
function Fitness() {
  const { user, profile, partner, displayName, partnerName, getProfile } = useProfile()
  const today = todayStr()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [rows, setRows] = useCachedState('page:fitness', []) // 这个月两个人的打卡(带着加油)
  const [loadedMonth, setLoadedMonth] = useCachedState('page:fitnessMonth', null) // 已经拿回来的是哪个月;和正在看的月不一样 = 还在加载
  const [synced, setSynced] = useState(false) // 这次进来以后,最新的资料拿回来了没
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(today) // 点中的那一天
  const [whose, setWhose] = useState('me') // 'me' = 我的,'us' = 我们一起,'them' = 对方的
  // 换分页:白色底块滑过去,下面的内容淡进来
  const tabsRef = useSwapIn(whose)
  const [history, setHistory] = useCachedState('page:fitnessHistory', []) // 最近 120 天两个人练过的日子和部位(算连续几周、最久没练的部位)

  // 打卡面板:editing = { day, workout }(workout 是那天已经有的打卡,没有就是 undefined);null = 面板没开
  const [editing, setEditing] = useState(null)
  const [parts, setParts] = useState([])
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [formError, setFormError] = useState('')
  // 面板里的照片。已有的:{ path, url };新选的(还没上传):{ blob, url }
  const [photos, setPhotos] = useState([])
  const [viewer, setViewer] = useState(null) // 全屏看图:{ urls, index }
  const fileInput = useRef(null)
  const viewerRef = useRef(null)

  // 给对方加油时写的那句话
  const [cheerText, setCheerText] = useState('')
  const [cheering, setCheering] = useState(false)

  async function load() {
    const [y, m] = month.split('-').map(Number)
    const last = new Date(y, m, 0).getDate() // 下个月的第 0 天 = 这个月最后一天
    const since = new Date()
    since.setDate(since.getDate() - 120)
    const [monthRes, historyRes] = await Promise.all([
      supabase
        .from('workouts')
        .select('*, workout_cheers(*)')
        .gte('day', `${month}-01`)
        .lte('day', `${month}-${String(last).padStart(2, '0')}`),
      supabase.from('workouts').select('user_id, day, parts').gte('day', toDateStr(since)),
    ])
    if (historyRes.data) setHistory(historyRes.data)
    if (monthRes.error) setError(monthRes.error.message)
    else {
      setError('')
      setRows(monthRes.data)
    }
    setLoadedMonth(month)
    setSynced(true)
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

  // 照片放在私人存储桶,每张都要领"临时门票"网址才能显示:{ 路径: 网址 }。格子里用小图,全屏才用原图
  const { full: photoUrls, thumb: thumbUrls } = usePhotos('workouts', rows.flatMap((row) => row.photos ?? []), {
    mine: (path) => path.startsWith(`${user.id}/`),
  })

  // 打开全屏后,直接滑到点的那一张
  useEffect(() => {
    if (viewer && viewerRef.current) viewerRef.current.scrollLeft = viewer.index * viewerRef.current.clientWidth
  }, [viewer])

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

  // 新选的照片在手机上是临时网址,用完要释放
  function releaseTemp(list) {
    list.forEach((p) => p.blob && URL.revokeObjectURL(p.url))
  }

  // 首页快捷入口「健身打卡」:直接打开今天的打卡面板。
  // 要等最新的资料:用旧的话可能不知道今天已经打过卡,一存就把原本的盖掉
  useQuickAction(synced, () => openSheet(today))

  function openSheet(day) {
    const workout = workoutOf(day, user.id)
    releaseTemp(photos)
    setEditing({ day, workout })
    setParts(workout?.parts ?? [])
    setNote(workout?.note ?? '')
    setPhotos((workout?.photos ?? []).map((path) => ({ path, url: thumbUrls[path] })))
    setConfirmDelete(false)
    setFormError('')
  }

  function closeSheet() {
    releaseTemp(photos)
    setPhotos([])
    setViewer(null)
    setEditing(null)
  }

  async function pickPhotos(e) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length)
    e.target.value = '' // 清掉,这样下次选同一张也会触发
    if (files.length === 0) return
    setFormError('')
    try {
      const added = []
      for (const file of files) {
        const blob = await resizeToFit(file, 1080)
        added.push({ blob, url: URL.createObjectURL(blob) })
      }
      setPhotos((prev) => [...prev, ...added])
    } catch (err) {
      setFormError(err.message)
    }
  }

  function removePhoto(index) {
    const p = photos[index]
    if (p.blob) URL.revokeObjectURL(p.url)
    setPhotos(photos.filter((_, i) => i !== index))
  }

  function togglePart(value) {
    setParts(parts.includes(value) ? parts.filter((p) => p !== value) : [...parts, value])
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setFormError('')

    try {
      // 先把新照片传上去,放在自己的文件夹(数据库规则只让人传到自己的文件夹)
      const paths = []
      for (const p of photos) {
        if (p.path) {
          paths.push(p.path)
          continue
        }
        const path = `${user.id}/${editing.day}-${Date.now()}-${paths.length}.jpg`
        await uploadPhoto('workouts', path, p.blob)
        paths.push(path)
      }

      // upsert = 那天还没打卡就新增,已经有了就修改(一个人一天只有一条)
      const { error } = await supabase
        .from('workouts')
        .upsert(
          { user_id: user.id, day: editing.day, parts, note: note.trim() || null, photos: paths },
          { onConflict: 'user_id,day' },
        )
      if (error) throw error

      // 被移除的照片从存储桶删掉;删不掉也不影响显示
      const removed = (editing.workout?.photos ?? []).filter((path) => !paths.includes(path))
      removePhotos('workouts', removed)

      closeSheet()
      load()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const id = editing.workout.id
    const { error } = await supabase.from('workouts').delete().eq('id', id)
    if (error) setFormError(error.message)
    else {
      removePhotos('workouts', editing.workout.photos ?? [])
      closeSheet()
      // 那天练了什么、照片、加油一起慢慢模糊消失,变回"还没练";下面的统计滑上来
      await vanish(`workout-${id}`, () => setRows((list) => list.filter((w) => w.id !== id)))
      load()
    }
  }

  // 加油:没写字就是送一颗心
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
          <span className="mood-detail-text" data-vanish={workout ? `workout-${workout.id}` : undefined}>
            <span className={`mood-detail-mood${workout ? '' : ' fit-muted'}`}>
              {workout ? partsLabel(workout.parts) : picked === today ? '还没练' : '休息'}
            </span>
            {workout?.note && <span className="mood-detail-note">{workout.note}</span>}
          </span>
          {isMe && (
            <button className="fit-edit" onClick={() => openSheet(picked)}>
              {workout ? '改一下' : '打卡'}
            </button>
          )}
        </div>

        {/* 照片:点一下全屏看,左右滑 */}
        {workout?.photos?.length > 0 && (
          <div
            className={`mem-thumbs fit-photos${workout.photos.length === 1 ? ' is-single' : ''}`}
            data-vanish={`workout-${workout.id}`}
          >
            {workout.photos.map((path, i) => (
              <div key={path} className="mem-thumb">
                <button
                  type="button"
                  className="mem-thumb-img"
                  onClick={() => setViewer({ urls: workout.photos.map((x) => photoUrls[x]), index: i })}
                  aria-label="查看大图"
                >
                  <img src={thumbUrls[path]} alt="" loading="lazy" />
                </button>
              </div>
            ))}
          </div>
        )}

        {cheers.length > 0 && (
          <ul className="fit-cheers" data-vanish={`workout-${workout.id}`}>
            {cheers.map((c) => {
              const from = getProfile(c.from_user)
              return (
                <li key={c.id} className="fit-cheer">
                  <Avatar url={from?.avatar_url} name={from?.name} size={20} />
                  <span>{c.message ?? '加油!'}</span>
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
              <Icon name="heart" size={20} />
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
  // ---- 我 / 对方:连续几周、这一周、这个月练了哪里、最近的打卡 ----
  const personId = whose === 'them' ? partner?.id : user.id
  const person = people.find((p) => p.id === personId)
  const personDays = history.filter((r) => r.user_id === personId).map((r) => r.day)
  const streak = weekStreak(personDays, today)
  const week = thisWeek(personDays, today)
  const weekCount = week.filter((d) => d.done).length
  const monthRows = rows.filter((r) => r.user_id === personId)
  const counts = partCounts(monthRows)
  const stale = stalePart(history.filter((r) => r.user_id === personId), today)
  const recent = [...monthRows].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 5)
  // 我们:两个人都练了的天数
  const bothDays = days.filter((day) => people.length === 2 && people.every((p) => workoutOf(day, p.id))).length

  // 最近的一次打卡:一张卡(练了什么、那句话、照片、收到的加油);对方的可以按一下加油
  function renderWorkout(workout) {
    const isMine = workout.user_id === user.id
    const cheers = [...(workout.workout_cheers ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
    return (
      <li key={workout.id} className="fit-card fit-recent" data-vanish={`workout-${workout.id}`}>
        <div className="fit-recent-top">
          <span className="fit-recent-text">
            <span className="fit-recent-parts">{partsLabel(workout.parts)}</span>
            <span className="fit-muted-small">{workout.day === today ? '今天' : dayHeading(workout.day)}</span>
          </span>
          {isMine ? (
            <button className="fit-edit" onClick={() => openSheet(workout.day)}>
              改一下
            </button>
          ) : (
            <button className="fit-cheer-quick" disabled={cheering} onClick={() => cheer(workout.id, '')} aria-label={`给${person?.name ?? 'ta'}加油`}>
              <Icon name="heart" size={14} /> 加油
            </button>
          )}
        </div>
        {workout.note && <p className="fit-recent-note">{workout.note}</p>}
        {workout.photos?.length > 0 && (
          <div className="mem-thumbs fit-photos">
            {workout.photos.map((path, i) => (
              <div key={path} className="mem-thumb">
                <button type="button" className="mem-thumb-img" onClick={() => setViewer({ urls: workout.photos.map((x) => photoUrls[x]), index: i })} aria-label="查看大图">
                  <img src={thumbUrls[path]} alt="" loading="lazy" />
                </button>
              </div>
            ))}
          </div>
        )}
        {cheers.length > 0 && (
          <ul className="fit-cheers">
            {cheers.map((c) => {
              const from = getProfile(c.from_user)
              return (
                <li key={c.id} className="fit-cheer">
                  <Avatar url={from?.avatar_url} name={from?.name} size={20} />
                  <span>{c.message ?? '加油!'}</span>
                </li>
              )
            })}
          </ul>
        )}
      </li>
    )
  }

  return (
    <div className="mood-page">
      <TopNav title="健身" back />

      {/* 我 / 我们 / ta */}
      {partner && (
        <div ref={tabsRef} className="seg-track fit-tabs" role="tablist">
          <SegmentPill index={['me', 'us', 'them'].indexOf(whose)} count={3} />
          {[
            { value: 'me', label: '我' },
            { value: 'us', label: '我们' },
            { value: 'them', label: partnerName ?? 'ta' },
          ].map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={whose === t.value}
              className={`fit-tab${whose === t.value ? ' is-on' : ''}`}
              onClick={() => {
                // 换到别的分页:轻轻震一下
                if (t.value !== whose) haptic()
                setWhose(t.value)
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {whose !== 'us' && (
        <>
          {/* 连续几周都有练:一周练过一天就算(健身要休息,用"天"算一休息就归零,太打击人) */}
          <section className="fit-streak">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3c2.5 4 7 6.5 7 12a7 7 0 0 1-14 0c0-3.5 2-5.5 3.5-8 .8 2.2 2.2 3.3 3.5 3.3-.8-2.5-.8-4.8 0-7.3z" />
              <path d="M12 21a3 3 0 0 1-3-3c0-2 1.5-2.8 3-5 1.5 2.2 3 3 3 5a3 3 0 0 1-3 3z" />
            </svg>
            <span className="fit-streak-text">
              <span className="fit-streak-label">连续练了</span>
              <span className="fit-num fit-streak-num">
                {streak}
                <span className="fit-streak-unit"> 周</span>
              </span>
              <span className="fit-streak-label">{streak > 0 ? '每个星期都有练' : '这星期练一次就开始算'}</span>
            </span>
          </section>

          {/* 这个星期:礼拜一到礼拜天 */}
          <section className="fit-card fit-week">
            <div className="fit-card-head">
              <span>这个星期</span>
              <span>
                练了 <strong>{weekCount}</strong> 天
              </span>
            </div>
            <div className="fit-week-days">
              {week.map((d) => (
                <span key={d.day} className={`fit-day${d.done ? ' is-done' : ''}${d.isToday ? ' is-today' : ''}${d.future ? ' is-future' : ''}`}>
                  <span className="fit-day-dot" aria-label={`星期${d.w}${d.done ? '练了' : '没练'}`}>
                    {d.done ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 12l4 4 10-10" />
                      </svg>
                    ) : null}
                  </span>
                  <span className="fit-day-w">{d.w}</span>
                </span>
              ))}
            </div>
          </section>

          {/* 这个月练了哪里:每个部位一条,练越多越长 */}
          {counts.length > 0 && (
            <section className="fit-card fit-parts-month">
              <div className="fit-card-head">
                <span>这个月练了哪里</span>
                <span>{monthRows.length} 天</span>
              </div>
              {counts.map((c) => (
                <div key={c.value} className="fit-part-row">
                  <span>{c.label}</span>
                  <span className="fit-part-track">
                    <span style={{ width: `${(c.n / counts[0].n) * 100}%` }} />
                  </span>
                  <span className="fit-num">{c.n}</span>
                </div>
              ))}
              {stale && (
                <p className="fit-stale">
                  {stale.label} 已经 {stale.days} 天没练了
                </p>
              )}
            </section>
          )}

          <h2 className="fit-section">最近</h2>
          {loading ? (
            <SkeletonRows count={2} height={64} />
          ) : recent.length === 0 ? (
            <p className="fit-muted-small fit-empty">{whose === 'me' ? '这个月还没打卡' : `${person?.name ?? 'ta'}这个月还没打卡`}</p>
          ) : (
            <ul className="fit-recent-list">{recent.map(renderWorkout)}</ul>
          )}
        </>
      )}

      {whose !== 'them' && (
      <button className="fab" onClick={() => openSheet(today)} aria-label="今天打卡">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>
      )}

      {whose === 'us' && (
      <>
      {/* 我们:两个人这个月各练几天、连续几周 */}
      <div className="fit-pair">
        {people.map((p) => {
          const pDays = history.filter((r) => r.user_id === p.id).map((r) => r.day)
          return (
            <div key={p.id} className="fit-card fit-pair-card">
              <span className="fit-pair-head">
                <Avatar url={p.avatarUrl} name={p.name} size={28} />
                <span>{p.name}</span>
              </span>
              <span className="fit-num fit-pair-num">
                {rows.filter((r) => r.user_id === p.id).length}
                <span className="fit-streak-unit"> 天</span>
              </span>
              <span className="fit-muted-small">连续 {weekStreak(pDays, today)} 周</span>
            </div>
          )
        })}
      </div>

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
              className={`mood-cell status-cell fit-cell${both ? ' is-same' : ''}${day === today ? ' is-today' : ''}${day === picked ? ' is-picked' : ''}${!loading && trained[0] ? ' has-data' : ''}`}
              disabled={day > today}
              onClick={() => {
                setPicked(day)
                setCheerText('')
              }}
              aria-label={`${dayHeading(day)} ${people.map((p, i) => `${p.name}${trained[i] ? '练了' : '没练'}`).join('、')}`}
            >
              {/* 上半格 people[0]、下半格 people[1]:练了就填上那个人的颜色 */}
              {trained.map((w, i) => (
                <span
                  key={i}
                  className={`status-half${loading ? ' skeleton' : ''}`}
                  style={!loading && w ? { background: people[i].id === user.id ? 'var(--me)' : 'var(--her)' } : undefined}
                  aria-hidden="true"
                />
              ))}
              <span className="mood-cell-date">{Number(day.slice(8))}</span>
            </button>
          )
        })}
      </div>

      {!loading && people.length === 2 && (
        <p className="fit-muted-small fit-both" data-vanish="fit-stats">
          {people.map((p, i) => (
            <span key={p.id}>
              <span className="fit-swatch" style={{ background: p.id === user.id ? 'var(--me)' : 'var(--her)' }} aria-hidden="true" />
              {i === 0 ? '上半格' : '下半格'}是{p.name}
              {' · '}
            </span>
          ))}
          这个月一起练了 <strong>{bothDays}</strong> 天
        </p>
      )}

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
      </>
      )}

      {/* 打卡面板:选练了哪些部位 + 一句话 */}
      {editing && (
        <Sheet title={<>{editing.day === today ? '今天' : dayHeading(editing.day)} 练了什么</>} label="打卡" onClose={closeSheet}>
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

            {/* 照片:一次可以选好几张,最多 4 张 */}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={pickPhotos} />
            <div className="mem-thumbs fit-photo-picker">
              {photos.map((p, i) => (
                <div key={p.path ?? p.url} className="mem-thumb">
                  <button
                    type="button"
                    className="mem-thumb-img"
                    onClick={() => setViewer({ urls: photos.map((x) => x.url), index: i })}
                    aria-label="查看大图"
                  >
                    <img src={p.url} alt="" />
                  </button>
                  <button type="button" className="mem-thumb-remove" onClick={() => removePhoto(i)} aria-label="移除这张照片">
                    <svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <path d="M2 2l10 10M12 2L2 12" />
                    </svg>
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button type="button" className="mem-thumb mem-thumb-add" onClick={() => fileInput.current.click()} aria-label="添加照片">
                  <Icon name="camera" size={22} />
                </button>
              )}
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
              {saving ? '保存中...' : editing.workout ? '保存' : '打卡'}
            </button>
            {editing.workout && (
              <button type="button" className="fit-delete" onClick={remove}>
                {confirmDelete ? '再点一次,确定删除' : '删掉这天的打卡'}
              </button>
            )}
          </form>
        </Sheet>
      )}

      {/* 全屏看图:左右滑看下一张,点一下关掉 */}
      {viewer &&
        createPortal(
          <div className="wish-viewer mem-viewer" role="dialog" aria-modal="true" aria-label="大图">
            <div className="mem-viewer-strip" ref={viewerRef}>
              {/* 用第几张当 key:还没领到网址的照片 url 是空的,不能拿来当 key */}
              {viewer.urls.map((url, i) => (
                <div key={i} className="mem-viewer-slide" onClick={() => setViewer(null)}>
                  <img src={url} alt="" />
                </div>
              ))}
            </div>
            <button className="wish-viewer-close" aria-label="关闭" onClick={() => setViewer(null)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Fitness
