import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { needsMemory, whenLabel } from '../lib/dateMemory'
import DateMemorySheet from './DateMemorySheet'
import './DateMemoryCard.css'

// 首页:约会过后(3 小时后到 7 天内)还没记成回忆的,出现一张卡片「昨天的约会 · 看电影」。
// 谁先记都可以,记好了两个人的卡片都消失;"这次不用"只收起自己这一张(存在这部手机上)
const DISMISS_KEY = 'dateMemoryDismissed'

function readDismissed() {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY)) ?? []
  } catch {
    return []
  }
}

function DateMemoryCard() {
  const [invites, setInvites] = useState([])
  const [dismissed, setDismissed] = useState(readDismissed)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function load() {
      const since = new Date(Date.now() - 8 * 24 * 3600e3).toISOString()
      supabase
        .from('date_invites')
        .select('id, title, place, starts_at, status, memory_id')
        .eq('status', 'accepted')
        .gte('starts_at', since)
        .lte('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: false })
        .then(({ data, error }) => !error && setInvites(data ?? []))
    }
    load()
    const channel = supabase
      .channel('home_date_memory')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'date_invites' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const invite = invites.find((i) => needsMemory(i, Date.now(), dismissed))
  if (!invite) return null

  function skip() {
    const next = [...dismissed, invite.id].slice(-30)
    setDismissed(next)
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(next))
    } catch {
      // 存不了也没关系:这次先收起来
    }
  }

  return (
    <section className="home-card dm-card" aria-label="约会记成回忆">
      <div className="dm-card-pics" aria-hidden="true">
        <span className="gfx-polaroid dm-card-pic is-left">
          <span className="gfx-polaroid-blank" />
        </span>
        <span className="gfx-polaroid dm-card-pic is-right">
          <span className="gfx-polaroid-blank dm-card-plus">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M12 6v12M6 12h12" />
            </svg>
          </span>
        </span>
      </div>
      <p className="dm-card-when">{whenLabel(invite.starts_at)}</p>
      <h2 className="dm-card-title">{[invite.title?.trim() || '约会', invite.place?.trim()].filter(Boolean).join(' · ')}</h2>
      <p className="dm-card-hint">放几张照片、写一句话,变成回忆</p>
      <div className="dm-card-actions">
        <button type="button" className="dm-card-skip" onClick={skip}>
          这次不用
        </button>
        <button type="button" className="sheet-primary dm-card-go" onClick={() => setOpen(true)}>
          记成回忆
        </button>
      </div>

      {open && (
        <DateMemorySheet
          invite={invite}
          onClose={() => setOpen(false)}
          onSaved={(memoryId) => {
            setOpen(false)
            setInvites((list) => list.map((i) => (i.id === invite.id ? { ...i, memory_id: memoryId } : i)))
          }}
        />
      )}
    </section>
  )
}

export default DateMemoryCard
