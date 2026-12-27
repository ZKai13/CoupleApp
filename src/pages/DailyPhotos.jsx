import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { removePhotos, usePhotos } from '../lib/storage'
import { dayHeading, shiftMonth, timeLabel, todayStr } from '../lib/dates'
import { vanish } from '../lib/vanish'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import { Knot } from '../components/Graphics'
import '../components/DailyPhoto.css'
import './DailyPhotos.css'

// 每天一张的照片墙:像贴在墙上的拍立得。一天一排,左边是 LEFT_USER_ID(和首页红线两端一样),右边是另一个人;
// 没拍的那一边是一个虚线框。点一排看那天两个人的大图和那句话
function DailyPhotos() {
  const { user, partner, getProfile } = useProfile()
  const today = todayStr()
  const [month, setMonth] = useState(today.slice(0, 7))
  // 拿回来的是哪个月的、有哪些;和正在看的月不一样 = 还在拿(rows 是 null,显示骨架屏)
  const [page, setPage] = useCachedState('page:daily', null)
  const rows = page?.month === month ? page.rows : null
  const [error, setError] = useState('')
  const [pickedDay, setPickedDay] = useState(null)
  const [slide, setSlide] = useState(0) // 刚刚往哪边翻:-1 = 上个月(从左边进来),1 = 下个月(从右边进来)

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()

  function load() {
    supabase
      .from('daily_photos')
      .select('*')
      .gte('day', `${month}-01`)
      .lte('day', `${month}-${String(daysInMonth).padStart(2, '0')}`)
      .then(({ data, error }) => {
        if (error) setError('还没设置好:要先在 Supabase 运行 supabase/daily_photos.sql')
        setPage((old) => ({ month, rows: data ?? (old?.month === month ? old.rows : []) }))
      })
  }
  useRealtime('daily_photos_page', ['daily_photos'], load, [month])

  function changeMonth(delta) {
    setSlide(delta)
    setMonth(shiftMonth(month, delta))
  }

  const urls = usePhotos('daily', (rows ?? []).map((r) => r.path), { mine: (path) => path.startsWith(`${user.id}/`) })

  // 按天整理:{ '2026-11-19': { left, right } }
  const leftId = LEFT_USER_ID
  const rightId = user.id === leftId ? partner?.id : user.id
  const byDay = {}
  for (const row of rows ?? []) {
    byDay[row.day] ??= {}
    byDay[row.day][row.user_id === leftId ? 'left' : 'right'] = row
  }

  async function remove(photo) {
    const { error } = await supabase.from('daily_photos').delete().eq('id', photo.id)
    if (error) return setError(error.message)
    removePhotos('daily', [photo.path])
    await vanish(`daily-${photo.id}`, () => setPage((old) => ({ ...old, rows: old.rows.filter((r) => r.id !== photo.id) })))
  }

  const picked = pickedDay ? byDay[pickedDay] : null
  // 有照片的日子,新的在前
  const days = Object.keys(byDay).sort().reverse()
  const bothDays = days.filter((d) => byDay[d].left && byDay[d].right).length
  const countOf = (id) => (rows ?? []).filter((r) => r.user_id === id).length
  const empty = rows !== null && rows.length === 0

  return (
    <div className="daily-page">
      <TopNav title="每天一张" backTo="/" />
      {error && <p className="daily-error">{error}</p>}

      <div className="daily-month">
        <span className="daily-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="daily-month-arrow" onClick={() => changeMonth(-1)} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="daily-month-arrow" onClick={() => changeMonth(1)} disabled={month >= today.slice(0, 7)} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>

      {/* 这个月拍了几天:一句话就好 */}
      {rows !== null && rows.length > 0 && (
        <p className="daily-summary">
          一起拍了 <b>{bothDays}</b> 天 · {getProfile(leftId)?.name ?? ''} {countOf(leftId)} 张 · {getProfile(rightId)?.name ?? ''} {countOf(rightId)} 张
        </p>
      )}

      {/* 拍立得照片墙:新的一天在最上面,两个人的照片并排、歪歪地贴着;没拍的那一边是虚线框。
          key={month}:换月份时整块换新的,新的一个月从翻过来的那一边滑进来 */}
      <div key={month} className={`daily-wall-days stagger-in${slide ? (slide < 0 ? ' from-left' : ' from-right') : ''}`}>
        {rows === null &&
          [0, 1].map((i) => (
            <div key={i} className="daily-day" aria-hidden="true">
              <span className="skeleton daily-date-skeleton" />
              <div className="daily-pair">
                <span className="skeleton daily-polaroid-skeleton" />
                <span className="skeleton daily-polaroid-skeleton" />
              </div>
            </div>
          ))}
        {days.map((day, i) => {
          const pair = byDay[day]
          return (
            <section key={day} className={`daily-day${day === today ? ' is-today' : ''}`}>
              <h2 className="daily-day-date">{day === today ? '今天' : dayHeading(day)}</h2>
              <button
                type="button"
                className={`daily-pair${pair.left && pair.right ? ' is-both' : ''}${i % 2 ? ' is-flip' : ''}`}
                aria-label={`${dayHeading(day)} 的照片`}
                onClick={() => setPickedDay(day)}
              >
                {[
                  [leftId, pair.left],
                  [rightId, pair.right],
                ].map(([id, photo], k) =>
                  photo ? (
                    <span key={photo.id} className={`daily-polaroid is-${k ? 'right' : 'left'}`} data-vanish={`daily-${photo.id}`}>
                      <span className="daily-polaroid-img">{urls.thumb[photo.path] && <img src={urls.thumb[photo.path]} alt="" loading="lazy" />}</span>
                      <span className="daily-polaroid-caption">{photo.caption || getProfile(id)?.name}</span>
                    </span>
                  ) : (
                    <span key={`none-${k}`} className={`daily-polaroid is-empty is-${k ? 'right' : 'left'}`}>
                      <span className="daily-polaroid-img" />
                      <span className="daily-polaroid-caption">{getProfile(id)?.name ?? ''} 没拍</span>
                    </span>
                  ),
                )}
              </button>
            </section>
          )
        })}
      </div>

      {empty && !error && (
        <div className="gfx-empty daily-wall-empty">
          <Knot width={96} />
          这个月还没有照片
        </div>
      )}

      {picked && (
        <Sheet title={dayHeading(pickedDay)} onClose={() => setPickedDay(null)}>
          {[
            [leftId, picked.left],
            [rightId, picked.right],
          ]
            .filter(([, photo]) => photo)
            .map(([id, photo]) => (
              <figure key={photo.id} className="daily-day-photo">
                <img className="daily-viewer-img" src={urls.full[photo.path]} alt="" />
                <figcaption className="daily-viewer-meta">
                  {photo.caption && <span className="daily-viewer-caption">{photo.caption}</span>}
                  <span className="daily-muted">
                    {getProfile(id)?.name} · {timeLabel(photo.created_at)}
                  </span>
                </figcaption>
                {photo.user_id === user.id && (
                  <button
                    className="daily-delete"
                    onClick={() => {
                      setPickedDay(null)
                      remove(photo)
                    }}
                  >
                    删掉这张
                  </button>
                )}
              </figure>
            ))}
        </Sheet>
      )}
    </div>
  )
}

export default DailyPhotos
