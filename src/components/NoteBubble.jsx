import { useProfile } from '../lib/ProfileContext'
import { timeLabel } from '../lib/dates'
import { useLongPress } from '../lib/longPress'
import { onlyLink, photoRatio, splitLinks } from '../lib/noteText'
import { linkLabel } from '../lib/shopping'
import Avatar from './Avatar'
import { Icon } from './Graphics'

// 被回复的那一张写成一行字(照片没有字,就写"照片")
export const noteSummary = (note) => note.content || '照片'

// 气泡里面的内容:引用的那一句、照片、文字和链接。聊天里和长按放大的那一张都用它
export function NoteContent({ note, quote, photoUrl, onQuote, onPhoto }) {
  const link = !note.photo && onlyLink(note.content)
  return (
    <>
      {quote && (
        <button type="button" className="note-quote" onClick={onQuote}>
          {noteSummary(quote)}
        </button>
      )}
      {note.photo && (
        <button type="button" className="note-photo" style={{ aspectRatio: photoRatio(note.photo) }} onClick={onPhoto} aria-label="看大图">
          {photoUrl && <img src={photoUrl} alt="" draggable="false" />}
        </button>
      )}
      {link ? (
        <a className="note-link-card" href={link} target="_blank" rel="noreferrer" draggable="false">
          <span className="note-link-icon">
            <Icon name="link" size={20} />
          </span>
          <span className="note-link-text">
            <strong>{linkLabel(link)}</strong>
            <span>{new URL(link).hostname.replace(/^www\./, '')}</span>
          </span>
        </a>
      ) : (
        note.content && (
          <span className="note-text">
            {splitLinks(note.content).map((part, i) =>
              part.href ? (
                <a key={i} href={part.href} target="_blank" rel="noreferrer" draggable="false">
                  {part.text}
                </a>
              ) : (
                part.text
              ),
            )}
          </span>
        )
      )}
    </>
  )
}

// 有照片的气泡不留白边;只有照片、没有字的连底色都不要
export const bubbleClass = (note) => `note-bubble${note.photo ? ' has-photo' : ''}${note.photo && !note.content && !note.reply_to ? ' is-photo-only' : ''}`

// 聊天里的一张纸条:头像 + 气泡 + 时间
export default function NoteBubble({ note, mine, isNew, quote, photoUrl, reaction, kept, read, onHold, onQuote, onPhoto, onRetry }) {
  const { getProfile } = useProfile()
  const author = getProfile(note.added_by)
  const sent = !note.status && !note.queued // 已经在数据库里的才能回应、收藏
  const hold = useLongPress(() => sent && onHold(note))
  const avatar = <Avatar url={author?.avatar_url} name={author?.name} size={32} />

  return (
    <div className={`note-row${mine ? ' is-mine' : ''}${isNew ? ' is-new' : ''}`}>
      {!mine && avatar}
      <div className="note-body">
        <div
          id={`note-${note.id}`}
          className={bubbleClass(note)}
          {...hold}
          // 键盘也打得开菜单(电脑上还可以按右键)
          tabIndex={0}
          aria-haspopup="menu"
          onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && sent && onHold(note)}
          onContextMenu={(e) => {
            e.preventDefault()
            if (sent) onHold(note)
          }}
        >
          <NoteContent note={note} quote={quote} photoUrl={photoUrl} onQuote={onQuote} onPhoto={onPhoto} />
          {reaction && (
            <span className={`note-reaction is-${reaction.name}`} role="img" aria-label={reaction.label}>
              <Icon name={reaction.name} size={reaction.name === 'heart' ? 14 : 18} />
            </span>
          )}
        </div>
        <div className="note-meta">
          {note.status === 'failed' ? (
            <button type="button" className="note-retry" onClick={onRetry}>
              没送出去,再送一次
            </button>
          ) : note.queued ? (
            '等待送出'
          ) : (
            timeLabel(note.created_at)
          )}
          {kept && <Icon name="bookmark" size={12} className="note-kept" />}
          {read && <span className="note-read">已读</span>}
        </div>
      </div>
      {mine && avatar}
    </div>
  )
}
