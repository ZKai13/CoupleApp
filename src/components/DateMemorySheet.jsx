import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptic'
import { resizeToFit } from '../lib/image'
import { memoryDay } from '../lib/dateMemory'
import Sheet from './Sheet'
import './DateMemorySheet.css'

// 约会 → 回忆:放照片、写一句话,存成一条回忆(标签「约会」,日期是约会那天),再把约会连到这条回忆。
// 首页的卡片和约会页都用这一个。onSaved(回忆编号)
const MAX_PHOTOS = 9

function DateMemorySheet({ invite, onClose, onSaved }) {
  const [photos, setPhotos] = useState([]) // [{ blob, url }]
  const [caption, setCaption] = useState('')
  const [title, setTitle] = useState(invite.title?.trim() || '约会')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const savedId = useRef(null) // 回忆已经建好了(照片上传失败再按一次,不会又多一条)

  // 关掉面板时把临时网址放掉
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  async function pick(e) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length)
    e.target.value = ''
    setError('')
    try {
      const added = []
      for (const file of files) {
        const blob = await resizeToFit(file, 1080)
        added.push({ blob, url: URL.createObjectURL(blob) })
      }
      setPhotos((list) => [...list, ...added])
    } catch (err) {
      setError(err.message)
    }
  }

  function remove(i) {
    URL.revokeObjectURL(photos[i].url)
    setPhotos(photos.filter((_, j) => j !== i))
  }

  async function save() {
    const name = title.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    try {
      const fields = { title: name.slice(0, 60), happened_on: memoryDay(invite.starts_at), description: caption.trim() || null, tag: '约会' }
      let id = savedId.current
      if (!id) {
        const { data, error } = await supabase.from('memories').insert(fields).select('id').single()
        if (error) throw error
        id = savedId.current = data.id
      }
      const paths = []
      for (const [i, p] of photos.entries()) {
        const path = `${id}/${Date.now()}-${i}.jpg`
        const { error } = await supabase.storage.from('memories').upload(path, p.blob, { contentType: 'image/jpeg' })
        if (error) throw error
        paths.push(path)
      }
      const { error: updateError } = await supabase.from('memories').update({ ...fields, photos: paths }).eq('id', id)
      if (updateError) throw updateError
      const { error: linkError } = await supabase.rpc('link_date_memory', { p_date: invite.id, p_memory: id })
      if (linkError) throw new Error(/link_date_memory/.test(linkError.message) ? '回忆存好了,但要先运行 date_memories.sql 才会连到约会' : linkError.message)
      haptic()
      onSaved(id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const when = new Date(invite.starts_at)
  const meta = [`${when.getMonth() + 1} 月 ${when.getDate()} 日`, invite.title?.trim(), invite.place?.trim()].filter(Boolean).join(' · ')

  return (
    <Sheet title="记成回忆" onClose={onClose}>
      <p className="dm-meta">{meta}</p>

      <div className="dm-photos">
        {photos.map((p, i) => (
          <span key={p.url} className="dm-photo">
            <img src={p.url} alt="" />
            <button type="button" className="dm-photo-remove" onClick={() => remove(i)} aria-label={`拿掉第 ${i + 1} 张`}>
              <svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </span>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button type="button" className="dm-photo dm-photo-add" onClick={() => fileRef.current.click()}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>{photos.length ? '再加' : '放照片'}</span>
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pick} />

      <label className="dm-field">
        <span>一句话</span>
        <textarea className="sheet-input dm-caption" rows={3} maxLength={1000} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <label className="dm-field">
        <span>名字</span>
        <input className="sheet-input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </label>

      {error && <p className="sheet-error" role="alert">{error}</p>}
      <button type="button" className="sheet-primary dm-save" disabled={!title.trim() || busy} onClick={save}>
        {busy ? '存进去中...' : '存进回忆'}
      </button>
    </Sheet>
  )
}

export default DateMemorySheet
