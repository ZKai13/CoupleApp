import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { dayHeading, parseDate, toDateStr, todayStr } from '../lib/dates'
import { builtinQuestion, missingQuestions } from '../lib/questions'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Doodle, Knot, WavyDivider } from '../components/Graphics'
import './Question.css'
import { vanish } from '../lib/vanish'
import Sheet from '../components/Sheet'

// 每日一问:每天一道题,两个人各自回答,自己答完才能看到对方的答案(这条规则在数据库里,见 supabase/daily_questions.sql)
function Question() {
  const { user, profile, partner, displayName, partnerName, getProfile } = useProfile()
  const today = todayStr()
  const [day, setDay] = useState(today) // 正在看哪一天的题(点"以前的问题"可以换)
  const [question, setQuestion] = useCachedState('page:question', null)
  const [loadedDay, setLoadedDay] = useCachedState('page:questionDay', null) // 已经拿回来的是哪一天;和正在看的那天不一样 = 还在加载,显示骨架屏
  const [answers, setAnswers] = useCachedState('page:answers', []) // 这天看得到的回答(对方的要自己答了才拿得到)
  const [status, setStatus] = useCachedState('page:answerStatus', []) // 最近一年多谁答了:[{ day, user_id }],只有"谁",没有内容
  const [history, setHistory] = useCachedState('page:questions', []) // 以前的题
  const [draft, setDraft] = useState('')
  const [editingAnswer, setEditingAnswer] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // 出题面板
  const [asking, setAsking] = useState(false)
  const [newQuestion, setNewQuestion] = useState('')
  const [queue, setQueue] = useState([]) // 我出的、还在排队的题
  const [askError, setAskError] = useState('')

  const shownDay = useRef(loadedDay) // 画面上的题是哪一天的
  useEffect(() => {
    shownDay.current = loadedDay
  })
  const filled = useRef(false) // 缺的日子补过了没:每次打开页面只补一次
  const load = useCallback(async () => {
    const since = parseDate(today)
    since.setDate(since.getDate() - 400)

    // 四件事一起问,不用一件等一件
    const results = await Promise.all([
      // 今天的题:还没出就让数据库出一道(先用自己出的题,没有就用题库这天的题)
      day === today
        ? supabase.rpc('pick_daily_question', { d: day, fallback: builtinQuestion(day) })
        : supabase.from('daily_questions').select('*').eq('day', day).maybeSingle(),
      supabase.from('daily_answers').select('user_id, answer').eq('day', day),
      supabase.rpc('answer_status', { since: toDateStr(since) }),
      supabase.from('daily_questions').select('day, text').lt('day', today).order('day', { ascending: false }).limit(400),
    ])

    // 不管成功失败都算"这天加载完了",出错时骨架屏才不会一直闪
    const otherDay = shownDay.current !== day
    setLoadedDay(day)
    const failed = results.find((r) => r.error)
    if (failed) {
      setError(failed.error.message)
      // 换到这一天却拿不到:不要留着另一天的题和答案
      if (otherDay) {
        setQuestion(null)
        setAnswers([])
      }
      return
    }
    const [q, a, s, h] = results
    setError('')
    setQuestion(q.data)
    // 没有资料时可能是 null:当成空的,页面才不会出错
    setAnswers(a.data ?? [])
    setStatus(s.data ?? [])
    const past = h.data ?? []

    // 没人打开 app 的日子没有出题:补上那天的题库题,留在往期里,以后可以补答
    const missing = filled.current ? [] : missingQuestions(past, today)
    if (missing.length === 0) {
      setHistory(past)
      return
    }
    filled.current = true
    const { error: fillError } = await supabase.rpc('fill_daily_questions', {
      days: missing.map((m) => m.day),
      texts: missing.map((m) => m.text),
    })
    // 补不了(没网络,或还没运行 questions_keep.sql):照旧只显示有的,下次再补
    if (fillError) filled.current = false
    setHistory(fillError ? past : [...past, ...missing].sort((x, y) => (x.day < y.day ? 1 : -1)))
  }, [day, today]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load()

    // 实时同步:我答了以后,对方一答这边马上就能看到
    const channel = supabase
      .channel('question_answers')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_answers' }, load)
      .subscribe()

    // 我还没答的时候,对方答了不会推过来(看不到对方的回答),所以回到 app 时重新问一次
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const loading = loadedDay !== day
  const mine = answers.find((a) => a.user_id === user.id)
  // 刚刚答完、正在揭晓对方答案的那一下(只在这一刻播一次动画)
  const [revealing, setRevealing] = useState(false)
  const theirs = answers.find((a) => a.user_id !== user.id)
  const answeredOn = (d, mineOnly) => status.some((s) => s.day === d && (s.user_id === user.id) === mineOnly)
  const theyAnswered = answeredOn(day, false)
  const asker = question?.asked_by && getProfile(question.asked_by)

  // 换去看另一天的题:清掉还没交的草稿,回到页面顶上
  function openDay(d) {
    setDay(d)
    setDraft('')
    setEditingAnswer(false)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function startEdit() {
    setDraft(mine.answer)
    setEditingAnswer(true)
  }

  async function submit(e) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setBusy(true)
    setError('')

    // upsert = 还没答就新增,答过了就修改
    const { error } = await supabase
      .from('daily_answers')
      .upsert({ day, user_id: user.id, answer: text, updated_at: new Date().toISOString() }, { onConflict: 'day,user_id' })

    setBusy(false)
    if (error) {
      // 改的时候对方刚好答了:数据库不让改了
      setError(theyAnswered ? `${partnerName ?? '对方'}已经答了,答案锁住不能改啦` : error.message)
      return
    }
    setDraft('')
    setEditingAnswer(false)
    // 对方早就答好了:这次一答完,对方的答案会从模糊变清楚(揭晓动画)
    if (theyAnswered) setRevealing(true)
    load()
  }

  async function loadQueue() {
    const { data, error } = await supabase
      .from('question_pool')
      .select('id, text')
      .is('used_on', null)
      .order('created_at', { ascending: true })
    if (error) setAskError(error.message)
    else setQueue(data)
  }

  function openAsk() {
    setNewQuestion('')
    setAskError('')
    setAsking(true)
    loadQueue()
  }

  async function addQuestion(e) {
    e.preventDefault()
    const text = newQuestion.trim()
    if (!text || busy) return
    setBusy(true)
    const { error } = await supabase.from('question_pool').insert({ text })
    setBusy(false)
    if (error) {
      setAskError(error.message)
      return
    }
    setNewQuestion('')
    loadQueue()
  }

  async function removeQuestion(id) {
    const { error } = await supabase.from('question_pool').delete().eq('id', id)
    if (error) setAskError(error.message)
    // 删掉的那道题慢慢模糊、消失,下面的滑上来
    else await vanish(`q-${id}`, () => setQueue((list) => list.filter((x) => x.id !== id)))
    loadQueue()
  }

  // 一个人的回答块:头像 + 名字,下面是回答
  // 回答还没拿回来时的灰条(两个人共用)
  const answerSkeleton = (
    <span className="q-answer-skeleton" aria-hidden="true">
      <span className="skeleton skeleton-line" style={{ width: '70%' }} />
      <span className="skeleton skeleton-line" style={{ width: '40%' }} />
    </span>
  )

  function renderPerson(name, avatarUrl, children) {
    return (
      <section className="q-answer">
        <span className="q-who">
          <Avatar url={avatarUrl} name={name} size={24} />
          <span className="q-name">{name}</span>
        </span>
        {children}
      </section>
    )
  }

  return (
    <div className="q-page">
      <TopNav title="每日一问" back />

      {/* 题目:不放卡片,上面一小段带结的红线,下面是大大的题目 */}
      <section className="q-card">
        <Knot />
        <div className="q-card-top">
          <span className="q-date">
            {day === today ? '今天' : dayHeading(day)}
            {/* 两个人都答好了:旁边画一颗小爱心 */}
            {mine && theirs && <Doodle kind="heart" size={18} />}
          </span>
          {day !== today && (
            <button className="q-today" onClick={() => openDay(today)}>
              回到今天
            </button>
          )}
        </div>
        {loading ? (
          <span className="q-text-skeleton" aria-hidden="true">
            <span className="skeleton q-line-skeleton" style={{ width: '90%' }} />
            <span className="skeleton q-line-skeleton" style={{ width: '55%' }} />
          </span>
        ) : (
          <h2 className="q-text">{question?.text ?? ' '}</h2>
        )}
        {asker && (
          <span className="q-asker">
            <Avatar url={asker.avatar_url} name={asker.name} size={20} />
            {asker.id === user.id ? '我' : asker.name || partnerName} 出的题
          </span>
        )}
      </section>

      {error && <p className="q-error" role="alert">出错了:{error}</p>}

      {/* 还在加载:不知道答过没有,先别显示输入框(不然答过的人会先看到输入框,再跳成答案) */}
      {renderPerson(
        displayName,
        profile.avatar_url,
        loading ? (
          answerSkeleton
        ) : !mine || editingAnswer ? (
          <form className="q-form" onSubmit={submit}>
            <textarea
              className="q-input"
              value={draft}
              maxLength={500}
              rows={3}
              placeholder="写下你的回答"
              aria-label="我的回答"
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="q-form-actions">
              {editingAnswer && (
                <button type="button" className="q-link" onClick={() => setEditingAnswer(false)}>
                  取消
                </button>
              )}
              <button className="sheet-primary q-submit" type="submit" disabled={!draft.trim() || busy || !question}>
                {busy ? '保存中...' : editingAnswer ? '保存' : '回答'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="q-answer-text">{mine.answer}</p>
            {/* 对方答了以后就锁住:不能看了对方的再回头改自己的 */}
            {!theyAnswered && (
              <button className="q-link" onClick={startEdit}>
                修改
              </button>
            )}
          </>
        ),
      )}

      {partner &&
        renderPerson(
          partnerName,
          partner.avatar_url,
          loading ? (
            answerSkeleton
          ) : theirs ? (
            <p className={`q-answer-text${revealing ? ' is-revealing' : ''}`} onAnimationEnd={() => setRevealing(false)}>
              {theirs.answer}
            </p>
          ) : theyAnswered ? (
            // 对方答好了但我还没答:模糊的两条代替文字,答完才揭晓
            <div className="q-locked">
              <span className="q-locked-lines" aria-hidden="true">
                <span />
                <span />
              </span>
              <span className="q-locked-hint">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />
                </svg>
                答好了,你答完就能看到
              </span>
            </div>
          ) : (
            <p className="q-waiting">还没答</p>
          ),
        )}

      {history.length > 0 && (
        <>
          {/* 今天和以前之间:一条软软的红色波浪线 */}
          <WavyDivider className="q-divider" />
          <h2 className="q-section-title">往期</h2>
          <ul className="q-history">
            {history.map((h) => (
              <li key={h.day}>
                <button className={`q-history-item${h.day === day ? ' is-on' : ''}`} onClick={() => openDay(h.day)}>
                  <span className="q-history-text">
                    <span className="q-history-date">{dayHeading(h.day)}</span>
                    <span className="q-history-question">{h.text}</span>
                  </span>
                  {/* 两个小头像:答了的亮,没答的淡 */}
                  <span className="q-history-who">
                    <span className={answeredOn(h.day, true) ? '' : 'is-dim'}>
                      <Avatar url={profile.avatar_url} name={displayName} size={22} />
                    </span>
                    {partner && (
                      <span className={answeredOn(h.day, false) ? '' : 'is-dim'}>
                        <Avatar url={partner.avatar_url} name={partnerName} size={22} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* 右下角 +:自己出一道题,排队等着被抽到 */}
      <button className="fab" onClick={openAsk} aria-label="出一道题">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {asking && (
        <Sheet title="出一道题" onClose={() => setAsking(false)}>
          <form className="q-form" onSubmit={addQuestion}>
            <input
              className="sheet-input"
              value={newQuestion}
              maxLength={100}
              placeholder="想问 ta 什么?"
              aria-label="题目"
              onChange={(e) => setNewQuestion(e.target.value)}
            />
            <button className="sheet-primary" type="submit" disabled={!newQuestion.trim() || busy}>
              {busy ? '保存中...' : '加进题库'}
            </button>
          </form>

          {askError && <p className="sheet-error" role="alert">{askError}</p>}

          {/* 我出的、还没轮到的题(对方看不到,轮到那天才揭晓) */}
          {queue.length > 0 && (
            <>
              <h3 className="q-queue-title">排队中</h3>
              <ul className="q-queue">
                {queue.map((item) => (
                  <li key={item.id} className="q-queue-item" data-vanish={`q-${item.id}`}>
                    <span className="q-queue-text">{item.text}</span>
                    <button className="q-queue-remove" onClick={() => removeQuestion(item.id)} aria-label={`删除 ${item.text}`}>
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M2 2l10 10M12 2L2 12" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Sheet>
      )}
    </div>
  )
}

export default Question
