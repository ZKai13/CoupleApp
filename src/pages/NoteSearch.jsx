import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayLabel, timeLabel } from '../lib/dates'
import { likeText, splitMatch } from '../lib/noteText'
import { isNetworkError } from '../lib/outbox'
import { usePhotos } from '../lib/storage'
import Avatar from '../components/Avatar'
import { Icon } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Notes.css'

const PAGE = 60

// 今天的写几点,今年的写几月几日,更早的把年份也写出来
function when(iso) {
  const label = dayLabel(iso)
  if (label === '今天') return timeLabel(iso)
  const d = new Date(iso)
  return label === '昨天' || d.getFullYear() === new Date().getFullYear() ? label : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

// 搜小纸条:打字 → 有这些字的纸条排成一列;还没打字 → 传过的照片。按一下跳回聊天里那一张
export default function NoteSearch() {
  const { user, getProfile } = useProfile()
  const navigate = useNavigate()
  // 搜什么写在网址里(?q=火锅):看完一张按返回,结果还在
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [text, setText] = useState(query)
  const [found, setFound] = useState(null) // { query, rows, more };query 和现在的不一样 = 还在找
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const words = query.split(' ').filter(Boolean)

  const timerRef = useRef(null)

  // 停下来 0.25 秒才去找,不会每打一个字就问一次数据库(debounce)
  function type(value, wait = 250) {
    setText(value)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setParams(value.trim() ? { q: value.trim().replace(/\s+/g, ' ') } : {}, { replace: true }), wait)
  }
  useEffect(() => () => clearTimeout(timerRef.current), [])

  function fetchPage(before) {
    let ask = supabase.from('notes').select('*').order('created_at', { ascending: false }).limit(PAGE)
    if (words.length === 0) ask = ask.not('photo', 'is', null)
    // 打了两个词(中间空一格):两个都要有
    for (const word of words) ask = ask.ilike('content', likeText(word))
    return before ? ask.lt('created_at', before) : ask
  }

  const fail = (error) => setError(isNetworkError(error) ? '没有网络,连上再搜' : `出错了:${error.message}`)

  useEffect(() => {
    let alive = true // 又打了别的字:这次的答案就不要了
    fetchPage().then(({ data, error }) => {
      if (!alive) return
      if (error) return fail(error)
      setError('')
      setFound({ query, rows: data, more: data.length === PAGE })
    })
    return () => {
      alive = false
    }
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMore() {
    setLoadingMore(true)
    const { data, error } = await fetchPage(found.rows.at(-1).created_at)
    setLoadingMore(false)
    if (error) return fail(error)
    setFound((f) => (f.query === query ? { ...f, rows: [...f.rows, ...data], more: data.length === PAGE } : f))
  }

  // 从照片换成打字(或反过来)时先放灰条;只是改了字,就留着上一次的,不会一直闪
  const showing = found && Boolean(found.query) === Boolean(query) ? found : null
  const rows = showing?.rows ?? []
  const { thumb } = usePhotos('notes', query ? [] : rows.map((n) => n.photo), { mine: (path) => path.startsWith(`${user.id}/`) })

  return (
    <div className="nsearch-page">
      <form
        className="nsearch-bar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          e.currentTarget.querySelector('input').blur() // 按键盘的"搜索":收起键盘看结果
        }}
      >
        <label className="nsearch-field">
          <Icon name="search" size={19} />
          <input
            type="text"
            enterKeyHint="search"
            autoFocus={!query}
            placeholder="搜小纸条"
            aria-label="搜小纸条"
            value={text}
            // 用拼音打字、还没选好字的时候(huo guo),先不要去找
            onChange={(e) => (e.nativeEvent.isComposing ? setText(e.target.value) : type(e.target.value))}
            onCompositionEnd={(e) => type(e.target.value)}
          />
          {text && (
            <button type="button" className="notes-plain" aria-label="清空" onClick={() => type('', 0)}>
              <Icon name="close" size={17} />
            </button>
          )}
        </label>
        <button type="button" className="nsearch-cancel" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/notes'))}>
          取消
        </button>
      </form>

      {error && <p className="notes-error" role="alert">{error}</p>}

      {!query && (showing === null || rows.length > 0) && (
        <>
          <h2 className="nsearch-title">照片</h2>
          <div className="nsearch-photos">
            {showing === null && !error && Array.from({ length: 6 }, (_, i) => <span key={i} className="skeleton" aria-hidden="true" />)}
            {rows.map((n) => (
              <Link key={n.id} to={`/notes?note=${n.id}`} aria-label={`${when(n.created_at)}的照片`}>
                {thumb[n.photo] && <img src={thumb[n.photo]} alt="" loading="lazy" />}
              </Link>
            ))}
          </div>
        </>
      )}

      {query && showing === null && !error && <SkeletonRows count={4} height={62} lead={32} />}
      {query && showing?.query === query && rows.length === 0 && <p className="notes-empty">没有找到「{query}」</p>}
      {query && rows.length > 0 && (
        <ul className="nsearch-list">
          {rows.map((n) => {
            const author = getProfile(n.added_by)
            return (
              <li key={n.id}>
                <Link to={`/notes?note=${n.id}`} className="nsearch-row">
                  <Avatar url={author?.avatar_url} name={author?.name} size={32} />
                  <span className="nsearch-text">
                    {splitMatch(n.content, showing.query.split(' ')).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text))}
                  </span>
                  <span className="nsearch-when">{when(n.created_at)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {showing?.more && (
        <button type="button" className="nsearch-more" disabled={loadingMore} onClick={loadMore}>
          更早的
        </button>
      )}
    </div>
  )
}
