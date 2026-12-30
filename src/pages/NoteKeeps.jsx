import { useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { dayLabel } from '../lib/dates'
import { photoRatio } from '../lib/noteText'
import { usePhotos } from '../lib/storage'
import { useRealtime } from '../lib/useRealtime'
import { vanish } from '../lib/vanish'
import { Envelope, Icon } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import TopNav from '../components/TopNav'
import './Wishlist.css' // 全屏看图(.wish-viewer)
import './Notes.css'

// 收藏:两个人一起存的一本小册子,重要的话不会被后面的纸条冲走
export default function NoteKeeps() {
  const { user, getProfile } = useProfile()
  const [keeps, setKeeps, loaded, setLoaded] = useCachedList('page:keeps')
  const [error, setError] = useState('')
  const [viewer, setViewer] = useState(null)
  const { full, thumb } = usePhotos(
    'notes',
    keeps.map((k) => k.note.photo).filter(Boolean),
    { mine: (path) => path.startsWith(`${user.id}/`) },
  )

  async function load() {
    // note:notes(*) = 顺便把那张纸条的内容也一起拿回来,不用再问第二次
    const { data, error } = await supabase.from('note_keeps').select('note_id, created_at, note:notes(*)').order('created_at', { ascending: false })
    if (error) setError(/note_keeps/.test(error.message) ? '要先在 Supabase 运行 supabase/notes_chat.sql' : error.message)
    else {
      setError('')
      setKeeps(data.filter((k) => k.note))
    }
    setLoaded(true)
  }
  useRealtime('note_keeps_page', ['note_keeps'], load)

  async function remove(id) {
    const { error } = await supabase.from('note_keeps').delete().eq('note_id', id)
    if (error) return setError(error.message)
    await vanish(`keep-${id}`, () => setKeeps((list) => list.filter((k) => k.note_id !== id)))
  }

  return (
    <div className="keeps-page">
      <TopNav title="收藏" back />
      {!loaded && <SkeletonRows count={3} height={104} />}
      {error && <p className="notes-error" role="alert">出错了:{error}</p>}
      {loaded && !error && keeps.length === 0 && (
        <p className="notes-empty">
          <Envelope className="notes-empty-heart" />
          长按一张小纸条,就可以收进来
        </p>
      )}
      <ul className="keeps-list">
        {keeps.map(({ note_id, note }) => (
          <li key={note_id} data-vanish={`keep-${note_id}`} className="keep">
            <div className="keep-body">
              {note.photo && (
                <button type="button" className="note-photo keep-photo" style={{ aspectRatio: photoRatio(note.photo) }} onClick={() => setViewer(note.photo)} aria-label="看大图">
                  {thumb[note.photo] && <img src={thumb[note.photo]} alt="" loading="lazy" />}
                </button>
              )}
              {note.content && <p className="keep-text">{note.content}</p>}
              <p className="keep-meta">
                {getProfile(note.added_by)?.name ?? '对方'}，{dayLabel(note.created_at)}
              </p>
            </div>
            <button type="button" className="notes-plain keep-remove" aria-label="取消收藏" onClick={() => remove(note_id)}>
              <Icon name="bookmark" size={20} />
            </button>
          </li>
        ))}
      </ul>

      {viewer &&
        createPortal(
          <div className="wish-viewer" role="dialog" aria-modal="true" aria-label="大图" onClick={() => setViewer(null)}>
            <img src={full[viewer]} alt="" />
            <button className="wish-viewer-close" aria-label="关闭">
              <Icon name="close" size={18} />
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}
