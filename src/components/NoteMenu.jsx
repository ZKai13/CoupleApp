import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../lib/haptic'
import { NoteContent, bubbleClass } from './NoteBubble'
import { Icon } from './Graphics'

// 对方的纸条可以送的回应。name 要和 supabase/notes_chat.sql 的 kind 一致,图在 Graphics.jsx
export const REACTIONS = [
  { name: 'heart', label: '爱心' },
  { name: 'smile', label: '笑' },
  { name: 'hug', label: '抱抱' },
  { name: 'cry', label: '哭哭' },
  { name: 'wow', label: '哇' },
]

const GAP = 10
const EDGE = 16 // 离屏幕边至少这么多

// 长按一张纸条:后面变模糊,那张纸条浮起来,上面是回应,下面是菜单。
// anchor:那张纸条原本在画面上的位置(getBoundingClientRect)
export default function NoteMenu({ note, anchor, mine, quote, photoUrl, reaction, kept, onReact, onAction, onClose }) {
  const bubbleRef = useRef(null)
  const barRef = useRef(null)
  const listRef = useRef(null)
  const [top, setTop] = useState(anchor.top)
  const [closing, setClosing] = useState(false)

  // 尽量留在原本的位置;上面放不下回应、下面放不下菜单,才移动一点
  useLayoutEffect(() => {
    const barSpace = barRef.current ? barRef.current.offsetHeight + GAP : 0
    const lowest = window.innerHeight - EDGE * 2 - listRef.current.offsetHeight - GAP - bubbleRef.current.offsetHeight
    const highest = EDGE * 3 + barSpace
    setTop(Math.max(highest, Math.min(anchor.top, lowest)))
  }, [anchor])

  // 打开时焦点放进菜单(键盘、读屏软件才知道现在在这里),关掉再还回去
  useEffect(() => {
    const before = document.activeElement
    listRef.current?.focus({ preventScroll: true })
    return () => before?.focus?.({ preventScroll: true })
  }, [])

  // 先淡出再真的关;after 是关了以后要做的事
  function close(after) {
    if (closing) return
    setClosing(true)
    setTimeout(() => {
      onClose()
      after?.()
    }, 140)
  }

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const items = [
    { id: 'reply', label: '回复', icon: 'reply' },
    { id: 'keep', label: kept ? '取消收藏' : '收藏', icon: 'bookmark' },
    { id: 'list', label: '加进清单', icon: 'plus' },
    note.content && { id: 'copy', label: '复制', icon: 'copy' },
    mine && { id: 'delete', label: '删除', icon: 'trash' },
  ].filter(Boolean)

  const side = mine ? { right: window.innerWidth - anchor.right } : { left: anchor.left }

  return createPortal(
    <div className={`note-menu${mine ? ' is-mine' : ''}${closing ? ' is-closing' : ''}`} onClick={() => close()}>
      <div className="note-menu-stack" style={{ top, ...side, '--from': `${anchor.top - top}px` }}>
        {!mine && (
          <div className="note-menu-bar" ref={barRef} role="group" aria-label="回应" onClick={(e) => e.stopPropagation()}>
            {REACTIONS.map((r) => (
              <button
                key={r.name}
                type="button"
                className={`note-menu-react is-${r.name}`}
                aria-label={r.label}
                aria-pressed={reaction === r.name}
                onClick={() => {
                  haptic()
                  close(() => onReact(r.name))
                }}
              >
                <Icon name={r.name} size={28} />
              </button>
            ))}
          </div>
        )}
        <div className={`${bubbleClass(note)}${mine ? ' is-mine' : ''}`} ref={bubbleRef} style={{ width: anchor.width }} inert>
          <NoteContent note={note} quote={quote} photoUrl={photoUrl} />
        </div>
        <div className="note-menu-list" ref={listRef} role="menu" aria-label="这张纸条" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`note-menu-item is-${item.id}`}
              onClick={() => {
                // 复制要在"手指按下去的那一刻"做,iPhone 才准,所以不等动画
                if (item.id === 'copy') {
                  onAction('copy')
                  close()
                } else close(() => onAction(item.id))
              }}
            >
              {item.label}
              <Icon name={item.icon} size={20} />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
