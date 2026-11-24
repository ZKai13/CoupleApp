import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { useSignedUrls } from '../lib/storage'
import { resizeToFit } from '../lib/image'
import { formatDate, todayStr } from '../lib/dates'
import { vanish } from '../lib/vanish'
import Sheet from './Sheet'
import { Icon } from './Graphics'
import './Surprise.css'

// 准备惊喜(设置里打开):写一段话、选一张照片、选哪一天给 ta 看。
// 那天之前 ta 完全看不到(数据库的规则挡着,连照片都拿不到),到了那天 ta 一打开首页就跳出来
export function SurpriseEditor({ onClose }) {
  const { user, partner, partnerName } = useProfile()
  const [list, setList] = useState(null) // 我准备好的惊喜;null = 还在拿
  const [day, setDay] = useState('')
  const [message, setMessage] = useState('')
  const [letter, setLetter] = useState('') // 长信(可以不写):放在"前 N 天"回顾的最后一页
  const [photo, setPhoto] = useState(null) // { file, preview }
  const [editing, setEditing] = useState(null) // 正在改哪一个(点列表里的那一个);null = 新的
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef(null)
  const other = partnerName ?? 'ta'

  async function load() {
    const { data, error } = await supabase.from('surprises').select('*').eq('from_user', user.id).order('show_on')
    if (error) {
      setError('还没设置好:要先在 Supabase 运行 supabase/surprises.sql')
      setList([])
    } else setList(data)
  }
  useEffect(() => {
    load()
    // 只在打开时拿一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 选好照片:先在面板上显示小图(还没传上去)
  useEffect(() => () => photo && URL.revokeObjectURL(photo.preview), [photo])
  function pickPhoto(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) setPhoto({ file, preview: URL.createObjectURL(file) })
  }

  // 点列表里的一个:放进下面的表格里改(照片不换就保留原本的)
  function startEdit(s) {
    setEditing(s)
    setDay(s.show_on)
    setMessage(s.message)
    setLetter(s.letter ?? '')
    setPhoto(null)
    setError('')
  }

  function resetForm() {
    setEditing(null)
    setDay('')
    setMessage('')
    setLetter('')
    setPhoto(null)
  }

  async function save(e) {
    e.preventDefault()
    if (!partner || !day || !message.trim() || busy) return
    setBusy(true)
    setError('')
    let photoPath = null
    try {
      if (photo) {
        const blob = await resizeToFit(photo.file, 1600)
        photoPath = `${user.id}/${Date.now()}.jpg`
        const { error } = await supabase.storage.from('surprises').upload(photoPath, blob, { contentType: 'image/jpeg' })
        if (error) throw error
      }
      const values = { show_on: day, message: message.trim(), letter: letter.trim() || null }
      const { error } = editing
        ? await supabase
            .from('surprises')
            .update(photoPath ? { ...values, photo_path: photoPath } : values)
            .eq('id', editing.id)
        : await supabase.from('surprises').insert({ ...values, to_user: partner.id, photo_path: photoPath })
      if (error) throw error
      // 换了照片:旧的那张删掉
      if (editing && photoPath && editing.photo_path) supabase.storage.from('surprises').remove([editing.photo_path])
      resetForm()
      load()
    } catch (err) {
      if (photoPath) supabase.storage.from('surprises').remove([photoPath])
      setError(err.message)
    }
    setBusy(false)
  }

  async function remove(s) {
    const { error } = await supabase.from('surprises').delete().eq('id', s.id)
    if (error) return setError(error.message)
    if (s.photo_path) supabase.storage.from('surprises').remove([s.photo_path])
    await vanish(`surprise-${s.id}`, () => setList((l) => l.filter((x) => x.id !== s.id)))
  }

  const urls = useSignedUrls('surprises', (list ?? []).map((s) => s.photo_path).filter(Boolean))
  const tomorrow = (() => {
    const d = new Date(`${todayStr()}T00:00:00`)
    d.setDate(d.getDate() + 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()

  return (
    <Sheet title="准备惊喜" onClose={onClose}>
      {list?.length > 0 && (
        <ul className="surprise-list">
          {list.map((s) => (
            <li
              key={s.id}
              className={`surprise-item${editing?.id === s.id ? ' is-editing' : ''}`}
              data-vanish={`surprise-${s.id}`}
              onClick={() => startEdit(s)}
            >
              {s.photo_path && urls[s.photo_path] ? (
                <img className="surprise-item-photo" src={urls[s.photo_path]} alt="" />
              ) : (
                <span className="surprise-item-photo is-empty" aria-hidden="true">
                  <Icon name="heart" size={18} />
                </span>
              )}
              <span className="surprise-item-body">
                <span className="surprise-item-day">
                  {formatDate(s.show_on)}
                  {s.seen_at ? ' · 看过了' : ''}
                </span>
                <span className="surprise-item-message">{s.message}</span>
                {s.letter && <span className="surprise-item-day">还有一封长信 · {s.letter.length} 字</span>}
              </span>
              <button
                className="surprise-item-remove"
                onClick={(e) => {
                  e.stopPropagation()
                  if (editing?.id === s.id) resetForm()
                  remove(s)
                }}
                aria-label={`删掉 ${formatDate(s.show_on)} 的惊喜`}
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M2 2l10 10M12 2L2 12" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="surprise-form" onSubmit={save}>
        <label className="settings-label" htmlFor="surprise-day">
          哪一天给{other}看
        </label>
        <input
          id="surprise-day"
          className="sheet-input"
          type="date"
          min={tomorrow}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />

        <label className="settings-label" htmlFor="surprise-message">
          想对{other}说的话
        </label>
        <textarea
          id="surprise-message"
          className="sheet-input surprise-textarea"
          maxLength={1000}
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />

        <label className="settings-label" htmlFor="surprise-letter">
          长信(可以不写,放在回顾的最后一页)
        </label>
        <textarea
          id="surprise-letter"
          className="sheet-input surprise-textarea is-letter"
          maxLength={5000}
          rows={10}
          value={letter}
          onChange={(e) => setLetter(e.target.value)}
        />
        {letter.length > 0 && <p className="surprise-count">{letter.length} / 5000</p>}

        <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
        {photo ? (
          <div className="surprise-photo-pick">
            <img src={photo.preview} alt="" />
            <button type="button" className="surprise-secondary" onClick={() => setPhoto(null)}>
              不放照片
            </button>
          </div>
        ) : (
          <button type="button" className="surprise-secondary surprise-add-photo" onClick={() => fileInput.current.click()}>
            <Icon name="camera" size={18} /> {editing?.photo_path ? '换一张照片' : '放一张照片'}
          </button>
        )}

        {error && (
          <p className="sheet-error" role="alert">
            {error}
          </p>
        )}
        <button className="sheet-primary surprise-save" type="submit" disabled={!partner || !day || !message.trim() || busy}>
          {busy ? '封起来中…' : editing ? '保存修改' : '封起来'}
        </button>
        {editing && (
          <button type="button" className="surprise-secondary" onClick={resetForm}>
            不改了
          </button>
        )}
      </form>
    </Sheet>
  )
}

// 首页:今天有给我的惊喜,而且还没看过,就先全屏跳出来。
// onOpenChange 告诉首页"惊喜开着",首页的印章等惊喜关掉才盖下去
export function SurpriseGate({ onOpenChange, onDone }) {
  const { user, getProfile } = useProfile()
  const [queue, setQueue] = useState([])

  useEffect(() => {
    // 数据库只会给"今天或以前、给我的"(规则挡着);没运行 surprises.sql 时会出错,就当没有
    supabase
      .from('surprises')
      .select('*')
      .eq('to_user', user.id)
      .is('seen_at', null)
      .order('show_on')
      .then(({ data, error }) => !error && setQueue(data ?? []))
  }, [user.id])

  const current = queue[0]
  useEffect(() => {
    onOpenChange?.(Boolean(current))
  }, [current, onOpenChange])

  // 开着的时候背后的首页不要滚动
  useEffect(() => {
    if (!current) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [current])

  const urls = useSignedUrls('surprises', current?.photo_path ? [current.photo_path] : [])

  if (!current) return null
  const from = getProfile(current.from_user)

  async function done() {
    // 先记好"看过了"再离开,不然马上回到首页时会再跳一次
    await supabase.rpc('mark_surprise_seen', { p_id: current.id })
    setQueue((q) => q.slice(1))
    // 最后一个也看完了:告诉首页(第 100 天会接着去看回顾)
    if (queue.length === 1) onDone?.()
  }

  return createPortal(
    <div className="surprise" role="dialog" aria-modal="true" aria-label={`${from?.name ?? ''}给你的惊喜`}>
      <div className="surprise-inner">
        {current.photo_path && (
          <div className="surprise-photo">{urls[current.photo_path] && <img src={urls[current.photo_path]} alt="" />}</div>
        )}
        <p className="surprise-message">{current.message}</p>
        <p className="surprise-from">— {from?.name}</p>
        <button className="sheet-primary surprise-continue" onClick={done}>
          收到了
        </button>
      </div>
    </div>,
    document.body,
  )
}
