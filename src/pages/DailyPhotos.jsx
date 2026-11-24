import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { useSignedUrls } from '../lib/storage'
import { dayHeading, shiftMonth, timeLabel, todayStr } from '../lib/dates'
import { vanish } from '../lib/vanish'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import { Knot } from '../components/Graphics'
import '../components/DailyPhoto.css'
import './DailyPhotos.css'

// 每天一张的照片墙:一个月排成日历,每一格是那天的照片。
// 两个人都拍了:一格斜斜分成两半(左上是 LEFT_USER_ID,和首页红线两端一样;右下是另一个人)。
// 点一格看那天两个人的大图和那句话
function DailyPhotos() {
  const { user, partner, getProfile } = useProfile()
  const today = todayStr()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [rows, setRows] = useState(null) // 这个月的照片;null = 还在拿
  const [error, setError] = useState('')
  const [pickedDay, setPickedDay] = useState(null)
  const [slide, setSlide] = useState(0) // 刚刚往哪边翻:-1 = 上个月(从左边进来),1 = 下个月(从右边进来)

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const blanks = new Date(y, m - 1, 1).getDay() // 1 号是星期几:前面空几格

  function load() {
    supabase
      .from('daily_photos')
      .select('*')
      .gte('day', `${month}-01`)
      .lte('day', `${month}-${String(daysInMonth).padStart(2, '0')}`)
      .then(({ data, error }) => {
        if (error) setError('还没设置好:要先在 Supabase 运行 supabase/daily_photos.sql')
        setRows(data ?? [])
      })
  }
  useRealtime('daily_photos_page', ['daily_photos'], load, [month])

  function changeMonth(delta) {
    setSlide(delta)
    setRows(null)
    setMonth(shiftMonth(month, delta))
  }

  const urls = useSignedUrls('daily', (rows ?? []).map((r) => r.path))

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
    supabase.storage.from('daily').remove([photo.path])
    await vanish(`daily-${photo.id}`, () => setRows((list) => list.filter((r) => r.id !== photo.id)))
  }

  const picked = pickedDay ? byDay[pickedDay] : null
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

      <div className="daily-wall">
        {'日一二三四五六'.split('').map((w) => (
          <span key={w} className="daily-weekday">
            {w}
          </span>
        ))}
      </div>

      {/* key={month}:换月份时整块换新的,新的一个月从翻过来的那一边滑进来 */}
      <div key={month} className={`daily-wall daily-wall-days${slide ? (slide < 0 ? ' from-left' : ' from-right') : ''}`}>
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`
          const pair = byDay[day]
          const photos = [pair?.left, pair?.right].filter(Boolean)
          const future = day > today
          return (
            <button
              key={day}
              type="button"
              className={`daily-cell${photos.length === 2 ? ' is-both' : ''}${day === today ? ' is-today' : ''}${future ? ' is-future' : ''}${rows === null ? ' skeleton' : ''}`}
              disabled={!photos.length}
              aria-label={photos.length ? `${dayHeading(day)} 的照片` : undefined}
              aria-hidden={future || undefined}
              onClick={() => setPickedDay(day)}
            >
              {photos.map((p, k) => (
                <span key={p.id} className={`daily-cell-img${photos.length === 2 ? (k === 0 ? ' is-first' : ' is-second') : ''}`} data-vanish={`daily-${p.id}`}>
                  {urls[p.path] && <img src={urls[p.path]} alt="" loading="lazy" />}
                </span>
              ))}
              <span className="daily-cell-date">{i + 1}</span>
            </button>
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
                <img className="daily-viewer-img" src={urls[photo.path]} alt="" />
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
