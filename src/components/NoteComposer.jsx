import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { resizeToFit } from '../lib/image'
import { noteSummary } from './NoteBubble'
import { Icon } from './Graphics'

const MAX_PHOTOS = 9
const MAX_SIDE = 1600

// 最下面的输入栏。打的字放在这里(不放在整页),每打一个字就只重画这一小块,纸条再多也不会卡
export default function NoteComposer({ replyTo, replyName, onCancelReply, onSend, onTyping, onStopTyping, onError }) {
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState([]) // 选好还没送的照片 [{ blob, url, width, height }]
  const inputRef = useRef(null)
  const canSend = Boolean(text.trim() || photos.length)

  // 字多了自己长高(最高约五行,之后在里面滚;上限写在 CSS)
  useLayoutEffect(() => {
    const el = inputRef.current
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px` // 2 = 上下边框
  }, [text])

  // 选了"回复":键盘直接打开
  useEffect(() => {
    if (replyTo) inputRef.current.focus()
  }, [replyTo])

  async function pickPhotos(e) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length)
    e.target.value = '' // 清掉,下次选同一张也会触发
    for (const file of files) {
      try {
        const blob = await resizeToFit(file, MAX_SIDE)
        const { width, height } = await createImageBitmap(blob)
        setPhotos((list) => [...list, { blob, url: URL.createObjectURL(blob), width, height }])
      } catch (err) {
        onError(err.message)
      }
    }
  }

  function submit(e) {
    e?.preventDefault()
    if (!canSend) return
    onSend({ content: text.trim(), photos })
    setText('')
    setPhotos([])
    onStopTyping()
  }

  return (
    <form className="notes-composer" onSubmit={submit}>
      {replyTo && (
        <div className="notes-replying">
          <span className="notes-replying-text">
            <strong>回复 {replyName}</strong>
            <span>{noteSummary(replyTo)}</span>
          </span>
          <button type="button" className="notes-plain" aria-label="不回复了" onClick={onCancelReply}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {photos.length > 0 && (
        <div className="notes-picked">
          {photos.map((p, i) => (
            <span key={p.url} className="notes-picked-item">
              <img src={p.url} alt="" />
              <button type="button" aria-label={`拿掉第 ${i + 1} 张`} onClick={() => setPhotos((list) => list.filter((x) => x !== p))}>
                <Icon name="close" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="notes-composer-row">
        <label className="notes-plain notes-camera">
          <input type="file" accept="image/*" multiple aria-label="发照片" onChange={pickPhotos} />
          <Icon name="camera" size={26} />
        </label>
        <textarea
          ref={inputRef}
          className="notes-input"
          rows={1}
          value={text}
          maxLength={500}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value.trim()) onTyping()
          }}
          onBlur={onStopTyping}
          onKeyDown={(e) => {
            // 电脑:Enter 送出、Shift+Enter 换行。手机的 Enter 是换行(按红色按钮送出)。
            // isComposing = 拼音还在选字,那个 Enter 不能当成送出
            const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && hasMouse) submit(e)
          }}
          placeholder="写一张小纸条..."
          aria-label="小纸条内容"
        />
        {/* preventDefault:按发送时输入框不会失去焦点,键盘就不会收起来 */}
        <button className="notes-send" type="submit" disabled={!canSend} aria-label="发送" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" />
          </svg>
        </button>
      </div>
    </form>
  )
}
