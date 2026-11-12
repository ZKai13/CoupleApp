import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { useSignedUrls } from '../lib/storage'
import { saveDailyPhoto } from '../lib/dailyPhoto'
import { timeLabel, todayStr } from '../lib/dates'
import Avatar from './Avatar'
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

// ---- 像 IG / Snapchat 的限时动态 ----
// 首页只放头像 + 一圈:有新的照片是胭脂色的圈,看过了变灰圈;按下去才全屏看照片。
// "看过了没"记在这支手机上(每个人各自的手机各自记)
const SEEN_KEY = 'dailySeen'
const STORY_MS = 5000 // 看几秒自动关(像限时动态)

function seenIds() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY)) ?? []
  } catch {
    return []
  }
}

function markSeen(id) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seenIds().filter((x) => x !== id)].slice(0, 30)))
  } catch {
    // 存不了:下次还是胭脂色的圈,不要紧
  }
}

// 全屏看一张:最上面一条进度条(5 秒走完自动关),按住暂停;点一下或往下滑关掉
function StoryViewer({ photo, url, name, avatarUrl, onClose, onReplace }) {
  const [paused, setPaused] = useState(false)
  const [closing, setClosing] = useState(false)
  const start = useRef(null)

  function close() {
    if (closing) return
    setClosing(true)
    // 收起来的动画(和打开一样,反过来)播完才真的关
    setTimeout(onClose, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200)
  }

  // 按下:暂停(像 IG 按住看久一点);放开:往下滑了一段就关,不然点一下也是关
  function down(e) {
    start.current = { y: e.clientY, t: e.timeStamp }
    setPaused(true)
  }
  function up(e) {
    setPaused(false)
    const s = start.current
    start.current = null
    if (!s) return
    const dy = e.clientY - s.y
    const held = e.timeStamp - s.t
    // 往下滑超过 80px,或者很快地点一下(不是按住):关掉
    if (dy > 80 || (held < 250 && Math.abs(dy) < 10)) close()
  }

  return createPortal(
    <div
      className={`story${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${name}今天的一张`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => setPaused(false)}
    >
      <div className="story-top">
        <span className="story-bar">
          <span className="story-bar-fill" style={{ animationPlayState: paused ? 'paused' : 'running', animationDuration: `${STORY_MS}ms` }} onAnimationEnd={close} />
        </span>
        <span className="story-who">
          <Avatar url={avatarUrl} name={name} size={32} />
          <span className="story-name">{name}</span>
          <span className="story-time">{timeLabel(photo.created_at)}</span>
          <button
            type="button"
            className="story-close"
            aria-label="关闭"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={close}
          >
            <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </span>
      </div>
      {url ? <img className="story-img" src={url} alt="" draggable={false} /> : <span className="story-loading" />}
      <div className="story-bottom">
        {photo.caption && <p className="story-caption">{photo.caption}</p>}
        {onReplace && (
          <button
            type="button"
            className="story-replace"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={onReplace}
          >
            换一张
          </button>
        )}
        <Link to="/daily" className="story-all" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          以前的每一张
        </Link>
      </div>
    </div>,
    document.body,
  )
}

// 一个人今天的那一张(首页"今天"卡片里):头像 + 一圈
//   有照片、还没看过 → 胭脂色的圈;看过了 → 灰色的圈;按下去全屏看
//   自己还没拍 → 虚线圈 + 小加号,按下去拍;对方还没拍 → 没有圈
export function TodayPhoto({ name, isMe, avatarUrl, photo, url, onSaved }) {
  const { user } = useProfile()
  const [viewing, setViewing] = useState(false)
  const [seen, setSeen] = useState(() => (photo ? seenIds().includes(photo.id) : false))
  const [compose, setCompose] = useState(null) // { file, preview }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)

  // 换了一张新的(对方又拍了):重新算看过了没
  const photoId = photo?.id
  useEffect(() => {
    setSeen(photoId ? seenIds().includes(photoId) : false)
  }, [photoId])

  function open() {
    setViewing(true)
    markSeen(photo.id)
    setSeen(true)
  }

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

  // 自己拍的不用"看过":自己的圈一直是灰的(像 IG 自己的限时动态)
  const ring = !photo ? (isMe ? 'is-empty' : 'is-none') : isMe || seen ? 'is-seen' : 'is-new'

  return (
    <>
      <button
        type="button"
        className={`story-ring ${ring}`}
        disabled={!photo && !isMe}
        aria-label={photo ? `看${name}今天的一张` : isMe ? '拍今天的一张' : `${name}今天还没拍`}
        onClick={() => (photo ? open() : inputRef.current?.click())}
      >
        <Avatar url={avatarUrl} name={name} size={44} />
        {isMe && !photo && (
          <span className="story-plus" aria-hidden="true">
            <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
              <path d="M8 3v10M3 8h10" />
            </svg>
          </span>
        )}
      </button>
      {isMe && <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />}

      {viewing && photo && (
        <StoryViewer
          photo={photo}
          url={url}
          name={name}
          avatarUrl={avatarUrl}
          onClose={() => setViewing(false)}
          onReplace={isMe ? () => inputRef.current?.click() : null}
        />
      )}
      {compose && <DailyPhotoCompose preview={compose.preview} busy={busy} error={error} onSend={send} onClose={closeCompose} />}
    </>
  )
}
