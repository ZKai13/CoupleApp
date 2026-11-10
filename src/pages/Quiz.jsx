import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { getQuestion, matchPercent, pickQuestions, scoreRound } from '../lib/quiz'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import SkeletonRows from '../components/SkeletonRows'
import { Seal } from '../components/Graphics'
import './Quiz.css'

function dateLabel(iso) {
  const d = new Date(iso)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

// 答题:每题两步,先"你自己"再"猜 ta",一共 10 步
function Play({ round, other, onDone, onClose }) {
  const ids = round.questions
  const [step, setStep] = useState(0)
  const [mine, setMine] = useState([])
  const [guess, setGuess] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const i = Math.floor(step / 2)
  const guessing = step % 2 === 1
  const q = getQuestion(ids[i])
  const picked = guessing ? guess[i] : mine[i]

  function choose(index) {
    if (busy) return
    const nextMine = guessing ? mine : Object.assign([...mine], { [i]: index })
    const nextGuess = guessing ? Object.assign([...guess], { [i]: index }) : guess
    setMine(nextMine)
    setGuess(nextGuess)
    // 选中的亮一下再换下一步,看得出按到了哪个
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (step < ids.length * 2 - 1) setStep(step + 1)
      else submit(nextMine, nextGuess)
    }, 180)
  }

  async function submit(m, g) {
    setBusy(true)
    const { error } = await supabase.from('quiz_answers').insert({ round_id: round.id, mine: m, guess: g })
    setBusy(false)
    if (error) return setError(error.message)
    onDone()
  }

  return (
    <Sheet title={`第 ${i + 1} / ${ids.length} 题`} onClose={onClose}>
      <div className="quiz-dots" aria-hidden="true">
        {ids.map((id, k) => (
          <span key={id} className={`quiz-dot${k < i ? ' is-done' : k === i ? ' is-now' : ''}`} />
        ))}
      </div>
      <p className="quiz-phase">{guessing ? `猜${other}会选` : '你自己'}</p>
      <h3 className="quiz-question">{q?.q}</h3>
      <div className="quiz-options">
        {q?.options.map((opt, k) => (
          <button key={opt} className={`quiz-option${picked === k ? ' is-on' : ''}`} disabled={busy} onClick={() => choose(k)}>
            {opt}
          </button>
        ))}
      </div>
      {error && <p className="sheet-error">{error}</p>}
      {step > 0 && (
        <button className="quiz-back" disabled={busy} onClick={() => setStep(step - 1)}>
          上一步
        </button>
      )}
    </Sheet>
  )
}

// 揭晓:每一题两个人各选了什么、谁猜中了
function Reveal({ round, me, them, other, onClose }) {
  const s = scoreRound(me, them)
  return (
    <Sheet title={dateLabel(round.created_at)} onClose={onClose}>
      <div className="quiz-score">
        <span>
          你猜中 <strong>{s.meCorrect}</strong>/{s.total}
        </span>
        <span>
          {other}猜中 <strong>{s.themCorrect}</strong>/{s.total}
        </span>
      </div>
      <ol className="quiz-reveal">
        {round.questions.map((id, k) => {
          const q = getQuestion(id)
          if (!q) return null
          const meRight = me.guess[k] === them.mine[k]
          const themRight = them.guess[k] === me.mine[k]
          return (
            <li key={id} className="quiz-reveal-item">
              <p className="quiz-reveal-q">{q.q}</p>
              <p className="quiz-reveal-row">
                <span className="quiz-who">你</span>
                {q.options[me.mine[k]]}
                <span className={`quiz-mark${themRight ? ' is-right' : ''}`}>{themRight ? `${other}猜中` : `${other}猜「${q.options[them.guess[k]]}」`}</span>
              </p>
              <p className="quiz-reveal-row">
                <span className="quiz-who">{other}</span>
                {q.options[them.mine[k]]}
                <span className={`quiz-mark${meRight ? ' is-right' : ''}`}>{meRight ? '你猜中' : `你猜「${q.options[me.guess[k]]}」`}</span>
              </p>
            </li>
          )
        })}
      </ol>
    </Sheet>
  )
}

// 默契小测验
function Quiz() {
  const { user, partner, partnerName } = useProfile()
  const [rounds, setRounds] = useState(null)
  const [status, setStatus] = useState([]) // 每一轮谁答了:[{ round_id, user_id }]
  const [answers, setAnswers] = useState([]) // 看得到的答案(自己的 + 自己答完了的那几轮对方的)
  const [loadError, setLoadError] = useState('')
  const [playing, setPlaying] = useState(null)
  const [revealing, setRevealing] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const [r, s, a] = await Promise.all([
      supabase.from('quiz_rounds').select('*').order('created_at', { ascending: false }),
      supabase.rpc('quiz_status'),
      supabase.from('quiz_answers').select('*'),
    ])
    if (r.error || s.error || a.error) {
      setLoadError('还没设置好:要先在 Supabase 运行 supabase/quiz.sql')
      setRounds([])
      return
    }
    setLoadError('')
    setRounds(r.data)
    setStatus(s.data ?? [])
    setAnswers(a.data)
    return s.data ?? []
  }

  useEffect(() => {
    load()
    const channel = supabase
      .channel('quiz')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_rounds' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_answers' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const other = partnerName ?? 'ta'
  const did = (round, uid) => status.some((s) => s.round_id === round.id && s.user_id === uid)
  const answerOf = (round, uid) => answers.find((a) => a.round_id === round.id && a.user_id === uid)

  // 揭晓了的轮(两个人的答案都看得到)
  const finished = (rounds ?? [])
    .map((round) => {
      const me = answerOf(round, user.id)
      const them = partner && answerOf(round, partner.id)
      return me && them ? { round, me, them, score: scoreRound(me, them) } : null
    })
    .filter(Boolean)
  const percent = matchPercent(finished.map((f) => f.score))

  const latest = rounds?.[0]
  const latestDone = latest && partner && did(latest, user.id) && did(latest, partner.id)

  async function newRound() {
    setBusy(true)
    const used = (rounds ?? []).flatMap((r) => r.questions)
    const { data, error } = await supabase.from('quiz_rounds').insert({ questions: pickQuestions(used) }).select().single()
    setBusy(false)
    if (error) return setLoadError(error.message)
    setRounds((list) => [data, ...(list ?? [])])
    setPlaying(data)
  }

  async function afterPlay() {
    const round = playing
    setPlaying(null)
    const fresh = await load()
    // 对方早就答完了:马上揭晓
    if (partner && fresh?.some((s) => s.round_id === round.id && s.user_id === partner.id)) setRevealing(round.id)
  }

  const revealed = revealing && finished.find((f) => f.round.id === revealing)

  return (
    <div className="quiz-page">
      <TopNav title="默契小测验" backTo="/more" />
      {loadError && <p className="quiz-error">{loadError}</p>}

      {rounds === null ? (
        <SkeletonRows count={2} height={120} />
      ) : (
        <>
          {/* 默契度:印章里写着百分比 */}
          <section className="quiz-hero">
            {percent === null ? (
              <p className="quiz-hero-text">答完第一轮,就知道你们有多默契</p>
            ) : (
              <>
                <Seal number={`${percent}%`} unit="默契" size={112} />
                <p className="quiz-hero-text">{finished.length} 轮</p>
              </>
            )}
          </section>

          {!loadError && partner && (
            <section className="quiz-now">
              {!latest || latestDone ? (
                <button className="quiz-primary" disabled={busy} onClick={newRound}>
                  开始新的一轮
                </button>
              ) : !did(latest, user.id) ? (
                <>
                  <p className="quiz-now-text">
                    {did(latest, partner.id) ? `${other}答完了,轮到你` : latest.created_by === user.id ? '新的一轮 · 5 题' : `${other}开了新的一轮`}
                  </p>
                  <button className="quiz-primary" onClick={() => setPlaying(latest)}>
                    开始答
                  </button>
                </>
              ) : (
                <p className="quiz-now-text">你答完了,等{other}答完就揭晓</p>
              )}
            </section>
          )}

          {finished.length > 0 && (
            <ul className="quiz-history">
              {finished.map((f) => (
                <li key={f.round.id}>
                  <button className="quiz-history-row" onClick={() => setRevealing(f.round.id)}>
                    <span className="quiz-history-date">{dateLabel(f.round.created_at)}</span>
                    <span className="quiz-history-score">
                      你 {f.score.meCorrect}/{f.score.total} · {other} {f.score.themCorrect}/{f.score.total}
                    </span>
                    <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 1l6 6-6 6" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {playing && <Play round={playing} other={other} onDone={afterPlay} onClose={() => setPlaying(null)} />}
      {revealed && <Reveal round={revealed.round} me={revealed.me} them={revealed.them} other={other} onClose={() => setRevealing(null)} />}
    </div>
  )
}

export default Quiz
