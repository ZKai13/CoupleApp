import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { useSignedUrls } from '../lib/storage'
import { saveDailyPhoto } from '../lib/dailyPhoto'
import { timeLabel, todayStr } from '../lib/dates'
import { Icon } from './Graphics'
import Sheet from './Sheet'
import './DailyPhoto.css'

// 看一张(大图 + 那句话);自己今天的那张可以换
// showAllLink:下面多一个"以前的每一张"(首页打开时用;已经在那一页就不用)
export function DailyPhotoViewer({ photo, url, name, onClose, onReplace, onDelete, showAllLink = false }) {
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
      {showAllLink && (
        <Link to="/daily" className="daily-all-link">
          以前的每一张
        </Link>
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
function DailyPhotoCompose({ preview, busy, error, onSend, onClose }) {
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

// 刚拍好、刚送来的照片(两分钟内)
const isFresh = (photo) => Date.now() - new Date(photo.created_at).getTime() < 2 * 60 * 1000

// 今天两个人的"每天一张"(首页"今天"卡片用)。null = 还没运行 daily_photos.sql,整个功能先藏起来
export function useTodayPhotos() {
  const [rows, setRows] = useState(undefined)

  function load() {
    supabase
      .from('daily_photos')
      .select('*')
      .eq('day', todayStr())
      .then(({ data, error }) => setRows(error ? null : data))
  }

  useRealtime('home_daily_photos', ['daily_photos'], load)

  const urls = useSignedUrls('daily', (rows ?? []).map((r) => r.path))
  return { rows, urls, reload: load }
}

// 一个人今天的那一张:有照片点了看大图;自己还没拍点了拍;对方还没拍是空的拍立得
export function TodayPhoto({ name, isMe, photo, url, onSaved }) {
  const { user } = useProfile()
  const [viewing, setViewing] = useState(false)
  const [compose, setCompose] = useState(null) // { file, preview }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)

  function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setViewing(false)
    setCompose({ file, preview: URL.createObjectURL(file) })
  }

  function closeCompose() {
    if (compose) URL.revokeObjectURL(compose.preview)
    setCompose(null)
  }

  async function send(caption) {
    setBusy(true)
    try {
      await saveDailyPhoto({ userId: user.id, day: todayStr(), file: compose.file, caption, old: photo })
      closeCompose()
      onSaved?.() // 不等实时同步,马上换成刚拍的
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={`today-photo${photo ? ' has-photo' : ''}`}
        disabled={!photo && !isMe}
        aria-label={photo ? `看${name}今天的一张` : isMe ? '拍今天的一张' : `${name}今天还没拍`}
        onClick={() => (photo ? setViewing(true) : inputRef.current?.click())}
      >
        {photo && url ? (
          // 刚拍的(两分钟内):照片像拍立得一样慢慢"显影"出来;以前的直接显示
          <img src={url} alt="" className={isFresh(photo) ? 'is-developing' : undefined} />
        ) : isMe && !photo ? (
          <Icon name="camera" size={20} />
        ) : null}
      </button>
      {isMe && <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />}

      {viewing && photo && (
        <DailyPhotoViewer
          photo={photo}
          url={url}
          name={name}
          onClose={() => setViewing(false)}
          onReplace={isMe ? () => inputRef.current?.click() : null}
          showAllLink
        />
      )}
      {compose && <DailyPhotoCompose preview={compose.preview} busy={busy} error={error} onSend={send} onClose={closeCompose} />}
    </>
  )
}
