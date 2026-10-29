import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { laterInvites } from '../lib/dateInvites'
import { InviteDetails, InviteRespond } from './DateInvite'

// 首页弹窗:对方发来、我还没回应、还没过期的约会邀请,一打开首页就跳出来。
// 回应了才不再出现;按"等下再看"先收起来,下次打开 app 再提醒
function DateInvitePopup() {
  const { user, partnerName } = useProfile()
  const [invite, setInvite] = useState(null)

  const load = useCallback(() => {
    supabase
      .from('date_invites')
      .select('*')
      .neq('created_by', user.id)
      .eq('status', 'pending')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at')
      .then(({ data }) => setInvite((data ?? []).find((row) => !laterInvites.has(row.id)) ?? null))
  }, [user.id])

  useEffect(() => {
    load()

    // 实时同步:正开着首页时对方发来邀请,马上跳出来
    const channel = supabase
      .channel('home_date_invites')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'date_invites' }, load)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [load])

  function later() {
    laterInvites.add(invite.id)
    setInvite(null)
    load() // 同时有好几个邀请的话,接着跳下一个
  }

  if (!invite) return null

  return createPortal(
    <div className="sheet-scrim" onClick={later}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="约会邀请" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">💌 {partnerName ?? '对方'} 约你出去</h2>
        </div>
        <InviteDetails invite={invite} />
        {/* key:换成下一个邀请时整块重新来过,不会留着上一个的"送出中..." */}
        <InviteRespond key={invite.id} invite={invite} onDone={load} />
        <button className="invite-link invite-later" onClick={later}>
          等下再看
        </button>
      </div>
    </div>,
    document.body,
  )
}

export default DateInvitePopup
