import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { resizeToFit } from '../lib/image'
import { ACTIVITY_LEVELS, calculateTargets } from '../lib/nutrition'
import { NOTE_MAX } from '../lib/food'
import { takePhoto } from '../lib/photoHandoff'
import { vanish } from '../lib/vanish'
import { timeLabel } from '../lib/dates'
import TopNav from '../components/TopNav'
import { Knot } from '../components/Graphics'
import './Food.css'

const round1 = (n) => Math.round(n * 10) / 10
const GOALS = { gain: '增肌', lose: '减脂', maintain: '维持' }

// 今天 0 点(手机的本地时间)
function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

// 照片(Blob)→ base64 文字,才能放进请求里送去云端小程序
function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('照片读不了'))
    reader.readAsDataURL(blob)
  })
}

// 加起来:卡路里、蛋白质、碳水、脂肪
function sumUp(list) {
  return list.reduce(
    (t, m) => ({ kcal: t.kcal + Number(m.kcal), protein: t.protein + Number(m.protein), carbs: t.carbs + Number(m.carbs), fat: t.fat + Number(m.fat) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

// 改了克数:卡路里和三大营养素按比例跟着变(以 AI 原本估的那份为基准)
function scaleItem(item, grams) {
  const ratio = item.base.grams > 0 ? grams / item.base.grams : 1
  return {
    ...item,
    grams,
    kcal: round1(item.base.kcal * ratio),
    protein: round1(item.base.protein * ratio),
    carbs: round1(item.base.carbs * ratio),
    fat: round1(item.base.fat * ratio),
  }
}

// 不知道几克也没关系:按 AI 估的份量,点"多一点""少一点"就好(倍数乘在 AI 原本估的克数上)
const PORTIONS = [
  { label: '半份', times: 0.5 },
  { label: '少一点', times: 0.75 },
  { label: '正常', times: 1 },
  { label: '多一点', times: 1.3 },
  { label: '两份', times: 2 },
]

// 一条进度:已吃 / 目标;超过目标变成错误色
function Bar({ label, value, target, unit }) {
  return (
    <div className="food-bar">
      <div className="food-bar-text">
        <span>{label}</span>
        <span className="food-num">
          {Math.round(value)}
          {target ? ` / ${target}` : ''} {unit}
        </span>
      </div>
      {target > 0 && (
        <div className="food-bar-track">
          <div className={`food-bar-fill${value > target ? ' is-over' : ''}`} style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
        </div>
      )}
    </div>
  )
}

// 底部面板的外框(和其他页面的面板一样)
function Sheet({ title, onClose, children }) {
  return createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">{title}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="关闭">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

// 饮食:拍照估算卡路里(Gemini,经过云端小程序 food-estimate),和每天的目标比
function Food() {
  const { user, partner, partnerName } = useProfile()
  const [whose, setWhose] = useState('me') // 'me' = 看自己的,'them' = 看对方的(只能看)
  const [meals, setMeals] = useState(null) // 今天两个人吃的;null = 还在加载
  const [goals, setGoals] = useState([]) // 两个人的每日目标
  const [error, setError] = useState('')

  // 拍照估算的面板
  const fileInput = useRef(null)
  const [review, setReview] = useState(null) // null = 没开;{ preview, blob, note, status: 'ready'|'working'|'review'|'saving', items, error }

  // 设定目标的面板
  const [goalForm, setGoalForm] = useState(null) // null = 没开;开着时是表单的内容
  const [goalSaveError, setGoalSaveError] = useState('')

  async function load() {
    const [mealRes, goalRes] = await Promise.all([
      supabase.from('meals').select('*').gte('eaten_at', startOfToday()).order('eaten_at', { ascending: false }),
      supabase.from('nutrition_goals').select('*'),
    ])
    if (mealRes.error) setError(mealRes.error.message)
    else {
      setError('')
      setMeals(mealRes.data)
    }
    if (goalRes.data) setGoals(goalRes.data)
  }

  // 从首页按"拍一餐"选好照片跳过来的:直接打开"补一句话"那一步
  useEffect(() => {
    const file = takePhoto()
    if (file) openPhoto(file)
  }, [])

  useEffect(() => {
    load()
    // 实时同步:对方一记、一删,这边马上看到
    const channel = supabase
      .channel('food_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meals' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nutrition_goals' }, load)
      .subscribe()
    // 放在后台过了午夜,回来时换成新的一天
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const isMe = whose === 'me'
  const personId = isMe ? user.id : partner?.id
  const myGoal = goals.find((g) => g.user_id === user.id)
  const goal = goals.find((g) => g.user_id === personId)
  const list = (meals ?? []).filter((m) => m.user_id === personId)
  const total = sumUp(list)
  const left = goal ? goal.kcal - Math.round(total.kcal) : null

  // ---- 拍照估算 ----
  // 选好照片:先缩小、打开面板,可以补一句话再按"估算"(不会马上送出去)
  function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // 清掉,下次选同一张也会触发
    if (file) openPhoto(file)
  }

  async function openPhoto(file) {
    try {
      // 缩小到最长边 1024px:上传快,对认食物也够清楚
      const blob = await resizeToFit(file, 1024)
      setReview({ preview: URL.createObjectURL(blob), blob, note: '', status: 'ready', items: [], error: '' })
    } catch (err) {
      setError(err.message)
    }
  }

  // 按"估算":照片 + 补的那句话 → 云端小程序 food-estimate → Gemini
  async function estimate() {
    setReview((r) => ({ ...r, status: 'working', error: '' }))
    try {
      const { data, error } = await supabase.functions.invoke('food-estimate', {
        body: { image: await toBase64(review.blob), mimeType: 'image/jpeg', note: review.note },
      })
      if (error) {
        // 云端小程序回的错误原因放在 error.context 里,拿出来给人看
        const detail = await error.context?.json?.().catch(() => null)
        throw new Error(detail?.error ?? '估算失败,等一下再试')
      }
      // 每一样记住 AI 原本估的数字(base),改克数、点份量时按比例算
      const items = data.items.map((item, i) => ({ ...item, key: i, base: { ...item } }))
      setReview((r) => ({ ...r, status: 'review', items }))
    } catch (err) {
      // 失败了回到"补一句话"那一步,可以直接再按一次
      setReview((r) => ({ ...r, status: 'ready', error: err.message }))
    }
  }

  function closeReview() {
    if (review?.preview) URL.revokeObjectURL(review.preview)
    setReview(null)
  }

  const setItems = (fn) => setReview((r) => ({ ...r, items: fn(r.items) }))

  async function saveMeal() {
    setReview((r) => ({ ...r, status: 'saving', error: '' }))
    // 同一餐的几样用同一个时间
    const eaten_at = new Date().toISOString()
    const rows = review.items.map(({ name, grams, kcal, protein, carbs, fat }) => ({
      eaten_at,
      name: name.trim() || '食物',
      grams,
      kcal,
      protein,
      carbs,
      fat,
    }))
    const { error } = await supabase.from('meals').insert(rows)
    if (error) {
      setReview((r) => ({ ...r, status: 'review', error: error.message }))
      return
    }
    closeReview()
    load()
  }

  async function removeMeal(id) {
    const { error } = await supabase.from('meals').delete().eq('id', id)
    if (error) return setError(error.message)
    // 删掉的那一行慢慢模糊、消失,下面的滑上来
    await vanish(`meal-${id}`, () => setMeals((all) => all.filter((m) => m.id !== id)))
    load()
  }

  // ---- 设定目标 ----
  function openGoal() {
    setGoalSaveError('')
    setGoalForm(myGoal?.profile ?? { sex: 'male', age: '', heightCm: '', weightKg: '', targetKg: '', activity: 'moderate', pace: 'slow' })
  }

  // 表单的字是文字,算之前变成数字;填得不完整或不合理就先不算
  let goalResult = null
  let goalProblem = ''
  if (goalForm && ['age', 'heightCm', 'weightKg', 'targetKg'].every((k) => String(goalForm[k]).trim() !== '')) {
    try {
      goalResult = calculateTargets({
        ...goalForm,
        age: Number(goalForm.age),
        heightCm: Number(goalForm.heightCm),
        weightKg: Number(goalForm.weightKg),
        targetKg: Number(goalForm.targetKg),
      })
    } catch (err) {
      goalProblem = err.message
    }
  }

  async function saveGoal() {
    const { kcal, protein, carbs, fat } = goalResult
    // upsert:还没有就新增,已经有了就改掉(一个人一行)
    const { error } = await supabase
      .from('nutrition_goals')
      .upsert({ user_id: user.id, profile: goalForm, kcal, protein, carbs, fat, updated_at: new Date().toISOString() })
    if (error) return setGoalSaveError(error.message)
    setGoalForm(null)
    load()
  }

  const field = (key) => (e) => setGoalForm({ ...goalForm, [key]: e.target.value })
  const reviewTotal = review ? sumUp(review.items) : null

  return (
    <div className="food-page">
      <TopNav
        title="饮食"
        backTo="/more"
        right={
          isMe && (
            <button className="food-goal-link" onClick={openGoal}>
              {myGoal ? '改目标' : '设目标'}
            </button>
          )
        }
      />

      {/* 我 / ta */}
      {partner && (
        <div className="food-tabs" role="tablist">
          {[
            { value: 'me', label: '我' },
            { value: 'them', label: partnerName ?? 'ta' },
          ].map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={whose === t.value}
              className={`food-tab${whose === t.value ? ' is-on' : ''}`}
              onClick={() => setWhose(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="food-error" role="alert">{error}</p>}

      {/* 今天:已吃 / 目标 */}
      <section className="food-summary">
        <p className="food-muted">今天</p>
        <p className="food-big">
          {Math.round(total.kcal).toLocaleString('en-US')}
          <span className="food-big-unit">{goal ? ` / ${goal.kcal.toLocaleString('en-US')} kcal` : ' kcal'}</span>
        </p>
        {left !== null && <p className="food-muted">{left >= 0 ? `还可以吃 ${left} kcal` : `超过 ${-left} kcal`}</p>}
        <div className="food-bars">
          <Bar label="蛋白质" value={total.protein} target={goal?.protein} unit="g" />
          <Bar label="碳水" value={total.carbs} target={goal?.carbs} unit="g" />
          <Bar label="脂肪" value={total.fat} target={goal?.fat} unit="g" />
        </div>
        {isMe && !myGoal && (
          <button className="food-set-goal" onClick={openGoal}>
            设定每日目标
          </button>
        )}
      </section>

      {/* 拍照(只有看自己的时候)。不加 capture:iPhone 会让你选"拍照"或"照片图库" */}
      {isMe && (
        <>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleFile} />
          <button className="food-shoot" onClick={() => fileInput.current.click()}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
            </svg>
            拍照 / 选照片
          </button>
        </>
      )}

      {/* 今天吃过的 */}
      {meals !== null && list.length === 0 ? (
        <div className="gfx-empty">
          <Knot width={96} />
          {isMe ? '今天还没记' : `${partnerName ?? 'ta'}今天还没记`}
        </div>
      ) : (
        <ul className="food-list">
          {list.map((m) => (
            <li key={m.id} className="food-row" data-vanish={`meal-${m.id}`}>
              <span className="food-row-time">{timeLabel(m.eaten_at)}</span>
              <span className="food-row-text">
                <span className="food-row-name">{m.name}</span>
                <span className="food-muted food-small">
                  {Math.round(m.grams)}g · 蛋白质 {Math.round(m.protein)}g
                </span>
              </span>
              <span className="food-num food-row-kcal">{Math.round(m.kcal)}</span>
              {m.user_id === user.id && (
                <button className="food-x" onClick={() => removeMeal(m.id)} aria-label={`删掉 ${m.name}`}>
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* 拍照估算的面板:看结果、改克数、存起来 */}
      {review && (
        <Sheet title="这一餐" onClose={closeReview}>
          <img className="food-preview" src={review.preview} alt="" />
          {/* 补一句话(选填):照片最难看出份量,说一句会准很多 */}
          {(review.status === 'ready' || review.status === 'working') && (
            <>
              <textarea
                className="sheet-input food-note"
                rows={2}
                maxLength={NOTE_MAX}
                placeholder="补一句(选填):饭只吃了一半、两块鸡、大碗的…"
                aria-label="补一句话"
                value={review.note}
                disabled={review.status === 'working'}
                onChange={(e) => setReview((r) => ({ ...r, note: e.target.value }))}
              />
              {review.error && <p className="sheet-error" role="alert">{review.error}</p>}
              <button className="sheet-primary food-full" onClick={estimate} disabled={review.status === 'working'}>
                {review.status === 'working' ? '正在看这是什么…' : '估算'}
              </button>
            </>
          )}

          {(review.status === 'review' || review.status === 'saving') && (
            <>
              {review.items.length === 0 && !review.error && <p className="food-muted food-center">没有认出食物,换一张试试</p>}
              <ul className="food-items">
                {review.items.map((item) => (
                  <li key={item.key} className="food-item">
                    <div className="food-item-top">
                      <input
                        className="sheet-input food-item-name"
                        value={item.name}
                        aria-label="食物名字"
                        onChange={(e) => setItems((items) => items.map((x) => (x.key === item.key ? { ...x, name: e.target.value } : x)))}
                      />
                      <button className="food-x" onClick={() => setItems((items) => items.filter((x) => x.key !== item.key))} aria-label={`拿掉 ${item.name}`}>
                        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <path d="M2 2l10 10M12 2L2 12" />
                        </svg>
                      </button>
                    </div>
                    <div className="food-item-bottom">
                      <label className="food-grams">
                        <input
                          className="sheet-input"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          value={item.grams}
                          aria-label={`${item.name} 的克数`}
                          onChange={(e) => {
                            const grams = Math.max(0, Number(e.target.value) || 0)
                            setItems((items) => items.map((x) => (x.key === item.key ? scaleItem(x, grams) : x)))
                          }}
                        />
                        g
                      </label>
                      <span className="food-muted food-small">
                        <strong className="food-num">{Math.round(item.kcal)} kcal</strong> · 蛋白质 {round1(item.protein)}g · 碳水 {round1(item.carbs)}g · 脂肪{' '}
                        {round1(item.fat)}g
                      </span>
                    </div>
                    {/* 不知道几克:按 AI 估的份量调整就好 */}
                    <div className="food-portions" role="radiogroup" aria-label={`${item.name} 的份量`}>
                      {PORTIONS.map((p) => {
                        const grams = round1(item.base.grams * p.times)
                        const on = Math.abs(item.grams - grams) < 0.05
                        return (
                          <button
                            key={p.label}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className={`food-portion${on ? ' is-on' : ''}`}
                            onClick={() => setItems((items) => items.map((x) => (x.key === item.key ? scaleItem(x, grams) : x)))}
                          >
                            {p.label}
                          </button>
                        )
                      })}
                    </div>
                  </li>
                ))}
              </ul>
              {review.items.length > 0 && <p className="food-num food-review-total">{Math.round(reviewTotal.kcal)} kcal</p>}
              {review.error && <p className="sheet-error" role="alert">{review.error}</p>}
              <button className="sheet-primary food-full" onClick={saveMeal} disabled={review.status === 'saving' || review.items.length === 0}>
                {review.status === 'saving' ? '存着…' : '存起来'}
              </button>
            </>
          )}
        </Sheet>
      )}

      {/* 设定目标的面板:问几个问题 → 算每天该吃多少 */}
      {goalForm && (
        <Sheet title="每天该吃多少" onClose={() => setGoalForm(null)}>
          <div className="food-goal">
            <div className="food-tabs" role="radiogroup" aria-label="性别">
              {[
                ['male', '男'],
                ['female', '女'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={goalForm.sex === value}
                  className={`food-tab${goalForm.sex === value ? ' is-on' : ''}`}
                  onClick={() => setGoalForm({ ...goalForm, sex: value })}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="food-fields">
              {[
                ['age', '年龄', 'numeric'],
                ['heightCm', '身高 cm', 'decimal'],
                ['weightKg', '现在体重 kg', 'decimal'],
                ['targetKg', '目标体重 kg', 'decimal'],
              ].map(([key, label, mode]) => (
                <label key={key} className="food-field">
                  {label}
                  <input className="sheet-input" type="number" inputMode={mode} value={goalForm[key]} onChange={field(key)} />
                </label>
              ))}
            </div>

            <label className="food-field">
              活动量
              <select className="sheet-input" value={goalForm.activity} onChange={field('activity')}>
                {ACTIVITY_LEVELS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="food-tabs" role="radiogroup" aria-label="速度">
              {[
                ['slow', '慢慢来'],
                ['normal', '正常'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={goalForm.pace === value}
                  className={`food-tab${goalForm.pace === value ? ' is-on' : ''}`}
                  onClick={() => setGoalForm({ ...goalForm, pace: value })}
                >
                  {label}
                </button>
              ))}
            </div>

            {goalProblem && <p className="sheet-error">{goalProblem}</p>}

            {goalResult && (
              <div className="food-goal-result">
                <p className="food-muted food-small">
                  {GOALS[goalResult.goal]} · 一天总消耗 {goalResult.tdee} kcal
                  {goalResult.goal !== 'maintain' && ` · 每周约 ${goalResult.weeklyKg} kg,大约 ${goalResult.weeks} 周`}
                </p>
                <p className="food-big">
                  {goalResult.kcal.toLocaleString('en-US')}
                  <span className="food-big-unit"> kcal / 天</span>
                </p>
                <p>
                  蛋白质 {goalResult.protein}g · 碳水 {goalResult.carbs}g · 脂肪 {goalResult.fat}g
                </p>
                <p className="food-muted food-small">照着吃 2~3 周,看体重变化再加减 100~200 kcal</p>
              </div>
            )}

            {goalSaveError && <p className="sheet-error">{goalSaveError}</p>}

            <button className="sheet-primary food-full" disabled={!goalResult} onClick={saveGoal}>
              用这个目标
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Food
