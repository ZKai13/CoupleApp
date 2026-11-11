import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { todayStr } from '../lib/dates'
import { Envelope } from './Graphics'
import './LetterNotice.css'

// 首页:有信到了日子、还没打开,就出现一条"有一封信可以打开了"
function LetterNotice() {
  const { user } = useProfile()
  const [count, setCount] = useState(0)

  useEffect(() => {
    // 数据库规则本来就只给"到了日子"的信,这里再挑还没打开的(表还没建就是 0)
    supabase
      .from('letters')
      .select('*', { count: 'exact', head: true })
      .eq('to_user', user.id)
      .is('opened_at', null)
      .lte('open_on', todayStr())
      .then(({ count, error }) => setCount(error ? 0 : (count ?? 0)))
  }, [user.id])

  if (!count) return null
  return (
    <Link to="/letters" className="letter-notice">
      <Envelope width={44} />
      <span className="letter-notice-text">{count > 1 ? `有 ${count} 封信可以打开了` : '有一封信可以打开了'}</span>
      <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1 1l6 6-6 6" />
      </svg>
    </Link>
  )
}

export default LetterNotice
