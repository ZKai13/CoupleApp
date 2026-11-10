import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { useSignedUrls } from '../lib/storage'
import { saveDailyPhoto } from '../lib/dailyPhoto'
import { timeLabel, todayStr } from '../lib/dates'
import { Icon } from './Graphics'
import Sheet from './Sheet'
import './DailyPhoto.css'

// 看一张(大图 + 那句话);自己今天的那张可以换
export function DailyPhotoViewer({ photo, url, name, onClose, onReplace, onDelete }) {
  return (
    <Sheet title={name} onClose={onClose}>
      <img className="daily-viewer-img" src={url} alt="" />
      <p className="daily-viewer-meta">
        {photo.caption && <span className="daily-viewer-caption">{photo.caption}</span>}
        <span className="daily-muted">{timeLabel(photo.created_at)}</span>
      </p>
      {onReplace && (
        <button className="daily-secondary" onClick={onReplace}>
          换一张
        </button>
      )}
      {onDelete && (
        <button className="daily-delete" onClick={onDelete}>
          删掉这张
        </button>
      )}
    </Sheet>
  )
}

// 拍好以后:看一下、补一句话、发出去
export function DailyPhotoCompose({ preview, busy, error, onSend, onClose }) {
  const [caption, setCaption] = useState('')
  return (
    <Sheet title="今天的一张" onClose={onClose}>
      <img className="daily-viewer-img" src={preview} alt="" />
      <input
        className="sheet-input daily-caption"
        placeholder="说一句(选填)"
        maxLength={60}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
      />
      {error && <p className="sheet-error">{error}</p>}
      <button className="sheet-primary daily-full" disabled={busy} onClick={() => onSend(caption)}>
        {busy ? '发送中…' : '发出去'}
      </button>
    </Sheet>
  )
}

// 首页的"今天的一张":两个人今天的照片并排(左右固定,和红线两端一样)
function DailyPhotoCard() {
  const { user, partner, displayName, partnerName } = useProfile()
  const [rows, setRows] = useState(undefined) // undefined = 还在加载;null = 还没运行 daily_photos.sql,整张卡藏起来
  const [viewing, setViewing] = useState(null)
  const [compose, setCompose] = useState(null) // { file, preview }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)
  const day = todayStr()

  function load() {
    supabase
      .from('daily_photos')
      .select('*')
      .eq('day', todayStr())
      .then(({ data, error }) => setRows(error ? null : data))
  }

  useEffect(() => {
    load()
    const channel = supabase
      .channel('home_daily_photos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_photos' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const urls = useSignedUrls('daily', (rows ?? []).map((r) => r.path))
  if (rows === null || !partner) return null

  const mine = rows?.find((r) => r.user_id === user.id)
  const theirs = rows?.find((r) => r.user_id === partner.id)
  const me = { id: user.id, name: displayName, photo: mine, me: true }
  const them = { id: partner.id, name: partnerName, photo: theirs, me: false }
  const people = user.id === LEFT_USER_ID ? [me, them] : [them, me]

  function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setViewing(null)
    setCompose({ file, preview: URL.createObjectURL(file) })
  }

  function closeCompose() {
    if (compose) URL.revokeObjectURL(compose.preview)
    setCompose(null)
  }

  async function send(caption) {
    setBusy(true)
    try {
      await saveDailyPhoto({ userId: user.id, day, file: compose.file, caption, old: mine })
      closeCompose()
      load() // 不等实时同步,马上换成刚拍的
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="home-card daily-card">
      <div className="daily-card-head">
        <h2 className="home-card-title">今天的一张</h2>
        <Link to="/daily" className="daily-all">
          全部
          <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 1l6 6-6 6" />
          </svg>
        </Link>
      </div>
      <div className="daily-pair">
        {people.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={`daily-slot${i === 1 ? ' is-right' : ''}`}
            disabled={!p.photo && !p.me}
            aria-label={p.photo ? `看${p.name}今天的一张` : p.me ? '拍今天的一张' : `${p.name}还没拍`}
            onClick={() => (p.photo ? setViewing(p) : inputRef.current?.click())}
          >
            <span className="gfx-polaroid daily-polaroid">
              {p.photo && urls[p.photo.path] ? (
                <img src={urls[p.photo.path]} alt="" />
              ) : (
                <span className="gfx-polaroid-blank daily-blank">
                  {p.me && !p.photo && <Icon name="camera" size={26} />}
                </span>
              )}
            </span>
            <span className="daily-name">{p.photo?.caption || (p.photo ? p.name : p.me ? '拍一张' : '还没拍')}</span>
          </button>
        ))}
      </div>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />

      {viewing && (
        <DailyPhotoViewer
          photo={viewing.photo}
          url={urls[viewing.photo.path]}
          name={viewing.name}
          onClose={() => setViewing(null)}
          onReplace={viewing.me ? () => inputRef.current?.click() : null}
        />
      )}
      {compose && <DailyPhotoCompose preview={compose.preview} busy={busy} error={error} onSend={send} onClose={closeCompose} />}
    </section>
  )
}

export default DailyPhotoCard
