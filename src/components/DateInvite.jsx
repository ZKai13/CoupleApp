import { useState } from 'react'
import { inviteCountdown, inviteWhen, respondInvite } from '../lib/dateInvites'
import { mapsUrl } from '../lib/maps'
import './DateInvite.css'
import { Icon } from './Graphics'

// 一个约会邀请的内容:几时、去哪里、行程。首页弹窗和约会页都用这一块。
// linkPlace = 地点可以点去地图;放在整张能点的卡片里时要关掉(按钮里面不能再放链接)
export function InviteDetails({ invite, linkPlace = true }) {
  const countdown = inviteCountdown(invite.starts_at)

  return (
    <div className="invite">
      {invite.title && <p className="invite-title">{invite.title}</p>}
      <p className="invite-when">
        <Icon name="clock" /> {inviteWhen(invite.starts_at)}
        {countdown && <span className="invite-countdown">{countdown}</span>}
      </p>
      {invite.place &&
        (linkPlace ? (
          // 点地点直接去 Google 地图
          <a className="invite-where is-link" href={mapsUrl(invite.place)} target="_blank" rel="noreferrer">
            <Icon name="pin" /> {invite.place}
          </a>
        ) : (
          <span className="invite-where">
            <Icon name="pin" /> {invite.place}
          </span>
        ))}
      {invite.plan.length > 0 && (
        // 行程:左边时间、右边做什么,像一张小时间表
        <ol className="invite-plan">
          {invite.plan.map((step, i) => (
            <li key={i} className="invite-step">
              <span className="invite-step-time">{step.time}</span>
              <span className="invite-step-text">{step.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// 收到邀请的人回应:"答应 ♥",或"想改一下"再写一句话。回应好了叫 onDone
export function InviteRespond({ invite, onDone }) {
  const [changing, setChanging] = useState(false) // 点了"想改一下",下面打开写字的框
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(answer) {
    setBusy(true)
    setError('')
    try {
      await respondInvite(invite.id, answer, answer === 'change' ? message : null)
      onDone()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="invite-respond">
      {changing ? (
        <>
          <textarea
            className="sheet-input invite-reply-input"
            value={message}
            maxLength={200}
            rows={2}
            placeholder="比如:可以晚一个小时吗?"
            aria-label="想改什么"
            autoFocus
            onChange={(e) => setMessage(e.target.value)}
          />
          <button className="sheet-primary" disabled={!message.trim() || busy} onClick={() => send('change')}>
            {busy ? '送出中...' : '送出'}
          </button>
          <button className="invite-link" onClick={() => setChanging(false)}>
            取消
          </button>
        </>
      ) : (
        <>
          <button className="sheet-primary" disabled={busy} onClick={() => send('accepted')}>
            {invite.status === 'accepted' ? '已经答应了 ♥' : '答应 ♥'}
          </button>
          <button className="invite-change" disabled={busy} onClick={() => setChanging(true)}>
            想改一下
          </button>
        </>
      )}
      {error && <p className="sheet-error" role="alert">{error}</p>}
    </div>
  )
}
