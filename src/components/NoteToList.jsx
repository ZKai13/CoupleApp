import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { todayStr } from '../lib/dates'
import { handoffMemory } from '../lib/memoryHandoff'
import { guessDay, guessName, guessTarget, splitLinks } from '../lib/noteText'
import { linkLabel } from '../lib/shopping'
import { Icon } from './Graphics'
import SegmentPill from './SegmentPill'
import Sheet from './Sheet'

const TARGETS = [
  { id: 'wishlist', label: '一起吃一起看', icon: 'food', to: '/wishlist' },
  { id: 'shopping', label: '购物清单', icon: 'cart', to: '/shopping' },
  { id: 'calendar', label: '日历', icon: 'calendar', to: '/calendar' },
  { id: 'memory', label: '回忆', icon: 'photo', to: '/memories' },
]
const WISH_KINDS = [
  { value: 'food', label: '想吃' },
  { value: 'movie', label: '想看' },
]

// "加进清单":把一张纸条变成想吃、要买、日历上的事,或一篇回忆。
// 名字、放哪里、哪一天都先猜好(lib/noteText.js),猜错可以改
export default function NoteToList({ note, photoUrl, onClose, onAdded }) {
  const navigate = useNavigate()
  const guess = guessTarget(note)
  const link = splitLinks(note.content).find((p) => p.href)?.href ?? null
  const [name, setName] = useState(() => guessName(note.content) || (link ? linkLabel(link) : ''))
  const [target, setTarget] = useState(guess === 'eat' || guess === 'watch' ? 'wishlist' : guess)
  const [kind, setKind] = useState(guess === 'watch' ? 'movie' : 'food')
  const [day, setDay] = useState(() => guessDay(note.content) ?? todayStr())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const maxLength = target === 'calendar' ? 30 : 50 // 数据库的上限

  async function add() {
    const title = name.trim().slice(0, maxLength)
    // 回忆要选日期、标签,所以带着内容过去那一页慢慢填
    if (target === 'memory') {
      handoffMemory({ title, description: note.content === title ? '' : note.content, photoUrl })
      return navigate('/memories')
    }
    setSaving(true)
    const { error } =
      target === 'wishlist'
        ? await supabase.from('wishlist_items').insert({ name: title, category: kind, ...(link && kind === 'food' ? { location: link.slice(0, 300) } : {}) })
        : target === 'shopping'
          ? await supabase.from('shopping_items').insert({ name: title })
          : await supabase.from('calendar_events').insert({ title, kind: 'other', start_day: day, end_day: day })
    setSaving(false)
    if (error) return setError(`没加进去:${error.message}`)
    onAdded(TARGETS.find((t) => t.id === target))
  }

  return (
    <Sheet title="加进清单" onClose={onClose}>
      <input className="sheet-input note-list-name" value={name} maxLength={maxLength} onChange={(e) => setName(e.target.value)} aria-label="名字" />
      <div role="radiogroup" aria-label="放去哪里">
        {TARGETS.map((t) => (
          <div key={t.id} className="note-target">
            <button type="button" role="radio" aria-checked={target === t.id} className="note-target-row" onClick={() => setTarget(t.id)}>
              <Icon name={t.icon} size={22} />
              <span>{t.label}</span>
              {target === t.id && <Icon name="check" size={20} />}
            </button>
            {target === t.id && t.id === 'wishlist' && (
              <div className="seg-track note-target-kinds" role="radiogroup" aria-label="想吃还是想看">
                <SegmentPill index={WISH_KINDS.findIndex((k) => k.value === kind)} count={WISH_KINDS.length} />
                {WISH_KINDS.map((k) => (
                  <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => setKind(k.value)}>
                    {k.label}
                  </button>
                ))}
              </div>
            )}
            {target === t.id && t.id === 'calendar' && (
              <input type="date" className="sheet-input note-target-day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="日期" />
            )}
          </div>
        ))}
      </div>
      {error && <p className="sheet-error" role="alert">{error}</p>}
      <button className="sheet-primary note-list-add" disabled={saving || (!name.trim() && target !== 'memory')} onClick={add}>
        加进去
      </button>
    </Sheet>
  )
}
