import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { resizeToFit, toBase64 } from '../lib/image'
import { ACTIVITY_LEVELS, calculateTargets } from '../lib/nutrition'
import { NOTE_MAX } from '../lib/food'
import { takePhoto } from '../lib/photoHandoff'
import { vanish } from '../lib/vanish'
import { timeLabel, todayStr } from '../lib/dates'
import { groupMeals, sumUp, togetherKeys, weekDays } from '../lib/meals'
import { useSignedUrls } from '../lib/storage'
import { LEFT_USER_ID } from '../lib/config'
import { insertOrQueue } from '../lib/outbox'
import { guessCategory } from '../lib/categories'
import { loadLastPayment, saveLastPayment } from '../lib/payments'
import { MEAL_CATEGORIES, buildExpense, loadMealSplit, mealTitle, saveMealSplit, toCents } from '../lib/mealExpense'
import MealExpense from '../components/MealExpense'
import TopNav from '../components/TopNav'
import Avatar from '../components/Avatar'
import Sheet from '../components/Sheet'
import { Knot } from '../components/Graphics'
// 全屏看图的样式(wish-viewer)和想吃想看、回忆共用
import './Wishlist.css'
import './Food.css'
import SegmentPill from '../components/SegmentPill'
import { useSwapIn } from '../lib/motion'
import { haptic } from '../lib/haptic'

const round1 = (n) => Math.round(n * 10) / 10
const GOALS = { gain: '增肌', lose: '减脂', maintain: '维持' }

// 几天前的 0 点(手机的本地时间):0 = 今天
function startOfDay(daysAgo = 0) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - daysAgo)
  return d.toISOString()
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

// 不知道几克也没关系:按 AI 估的份量点几份就好(倍数乘在 AI 原本估的克数上)
const PORTIONS = [
  { label: '½', times: 0.5 },
  { label: '1', times: 1 },
  { label: '1½', times: 1.5 },
  { label: '2', times: 2 },
]

// 三大营养素:名字、颜色(CSS 变量,深色模式会换)
const MACROS = [
  { key: 'protein', label: '蛋白质', color: 'var(--macro-protein)' },
  { key: 'carbs', label: '碳水', color: 'var(--macro-carbs)' },
  { key: 'fat', label: '脂肪', color: 'var(--macro-fat)' },
]

// 圆环:pct = 0~1(超过 1 就画满,颜色换成提醒色)。中间放 children
function Ring({ size, stroke, pct, color, label, children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const over = pct > 1
  return (
    <span className="food-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-strong)" strokeWidth={stroke} />
        <circle
          className="food-ring-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? 'var(--error)' : color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${Math.min(1, Math.max(0, pct)) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <span className="food-ring-center">{children}</span>}
    </span>
  )
}

const kcalText = (n) => Math.round(n).toLocaleString('en-US')

// 饮食:拍照估算卡路里(Gemini,经过云端小程序 food-estimate),和每天的目标比
function Food() {
  const { user, profile, partner, partnerName } = useProfile()
  const [whose, setWhose] = useState('me') // 'me' = 自己的,'us' = 我们的餐桌(两个人一起),'them' = 对方的(只能看)
  // 换分页:白色底块滑过去,下面的内容淡进来
  const tabsRef = useSwapIn(whose)
  const [meals, setMeals] = useCachedState('page:meals', null) // 最近 7 天两个人吃的;null = 还在加载
  const [goals, setGoals] = useCachedState('page:goals', []) // 两个人的每日目标
  const [error, setError] = useState('')
  const [bigPhoto, setBigPhoto] = useState(null) // 全屏看的那张照片的网址;null = 没开

  // 拍照估算的面板
  const fileInput = useRef(null)
  const [review, setReview] = useState(null) // null = 没开;{ preview, blob, note, status: 'ready'|'working'|'review'|'saving', items, error }

  // 设定目标的面板
  const [goalForm, setGoalForm] = useState(null) // null = 没开;开着时是表单的内容
  const [goalSaveError, setGoalSaveError] = useState('')

  async function load() {
    const [mealRes, goalRes] = await Promise.all([
      // 拿最近 7 天:今天的列表 + 上面一周的小圈都用得到
      supabase.from('meals').select('*').gte('eaten_at', startOfDay(6)).order('eaten_at', { ascending: false }),
      supabase.from('nutrition_goals').select('*'),
    ])
    if (mealRes.error) setError(mealRes.error.message)
    else {
      setError('')
      setMeals(mealRes.data)
    }
    if (goalRes.data) setGoals(goalRes.data)
  }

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
  const goalOf = (id) => goals.find((g) => g.user_id === id)
  const goal = goalOf(personId)
  const today = startOfDay(0)
  const todayRows = (meals ?? []).filter((m) => m.eaten_at >= today)
  const todayGroups = groupMeals(todayRows)
  const list = todayGroups.filter((g) => g.user_id === personId)
  const total = sumUp(todayRows.filter((m) => m.user_id === personId))
  const left = goal ? goal.kcal - Math.round(total.kcal) : null
  const week = weekDays(meals ?? [], personId, goal?.kcal)
  const together = togetherKeys(todayGroups)
  // 两个人的顺序:LEFT_USER_ID 那个人永远在左边(和首页红线一样)
  const couple = [user.id, partner?.id].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) couple.reverse()
  const nameOf = (id) => (id === user.id ? '我' : (partnerName ?? 'ta'))
  const photoUrls = useSignedUrls('meals', todayGroups.map((g) => g.photo_path).filter(Boolean))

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
      // expense:顺便记账要填的东西。分法、付款方式默认上次用的
      const expense = { amount: '', category: 'food', split: loadMealSplit(), payment: loadLastPayment() }
      setReview({ preview: URL.createObjectURL(blob), blob, note: '', status: 'ready', items: [], error: '', expense })
    } catch (err) {
      setError(err.message)
    }
  }

  // 从首页按"拍一餐"选好照片跳过来的:直接打开"补一句话"那一步
  useEffect(() => {
    const file = takePhoto()
    if (file) openPhoto(file)
  }, [])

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
      // 认出来是甜品、饮料:分类帮忙先选好(猜不到就是吃饭)
      const guess = guessCategory(mealTitle(items))
      const category = MEAL_CATEGORIES.includes(guess) ? guess : 'food'
      setReview((r) => ({ ...r, status: 'review', items, expense: { ...r.expense, category } }))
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
    // 照片跟着这一餐存起来(列表、餐桌照片墙用)。传不上去(还没运行 meals_photos.sql)也照样记,只是没照片
    let photo_path = null
    if (review.blob) {
      const path = `${user.id}/${Date.now()}.jpg`
      const { error: upError } = await supabase.storage.from('meals').upload(path, review.blob, { contentType: 'image/jpeg' })
      if (!upError) photo_path = path
    }
    const rows = review.items.map(({ name, grams, kcal, protein, carbs, fat }) => ({
      eaten_at,
      name: name.trim() || '食物',
      grams,
      kcal,
      protein,
      carbs,
      fat,
      ...(photo_path ? { photo_path } : {}),
    }))
    let { error } = await supabase.from('meals').insert(rows)
    // 数据库还没有 photo_path 这一栏:不带照片再存一次
    if (error && photo_path) {
      supabase.storage.from('meals').remove([photo_path])
      ;({ error } = await supabase.from('meals').insert(rows.map(({ photo_path: _drop, ...r }) => r)))
    }
    if (error) {
      setReview((r) => ({ ...r, status: 'review', error: error.message }))
      return
    }
    // 顺便记账:填了金额才记。没网络就先放进待寄信箱(和记账页一样),有网络自动补送
    const { expense } = review
    if (toCents(expense.amount) > 0) {
      const { error: expError } = await insertOrQueue(
        'expenses',
        buildExpense({ ...expense, items: review.items, day: todayStr() }),
      )
      if (expError) setError(`这一餐记好了,但账没记上:${expError.message}`)
      else {
        saveLastPayment(expense.payment)
        saveMealSplit(expense.split)
      }
    }
    closeReview()
    load()
  }

  // 删掉一餐:这一餐的每一样、照片一起删
  async function removeMeal(group) {
    const { error } = await supabase.from('meals').delete().in('id', group.ids)
    if (error) return setError(error.message)
    if (group.photo_path) supabase.storage.from('meals').remove([group.photo_path])
    // 删掉的那一张慢慢模糊、消失,下面的滑上来
    await vanish(`meal-${group.key}`, () => setMeals((all) => all.filter((m) => !group.ids.includes(m.id))))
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
        back
        right={
          isMe && (
            <button className="food-goal-link" onClick={openGoal}>
              {myGoal ? '改目标' : '设目标'}
            </button>
          )
        }
      />

      {/* 我 / 我们 / ta */}
      {partner && (
        <div ref={tabsRef} className="seg-track food-tabs" role="tablist">
          <SegmentPill index={['me', 'us', 'them'].indexOf(whose)} count={3} />
          {[
            { value: 'me', label: '我' },
            { value: 'us', label: '我们' },
            { value: 'them', label: partnerName ?? 'ta' },
          ].map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={whose === t.value}
              className={`food-tab${whose === t.value ? ' is-on' : ''}`}
              onClick={() => {
                // 换到别的分页:轻轻震一下
                if (t.value !== whose) haptic()
                setWhose(t.value)
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="food-error" role="alert">{error}</p>}

      {whose === 'us' ? (
        <>
          {/* 我们的餐桌:两个人的圆环并排,点一个去看那个人的 */}
          <div className="food-couple">
            {couple.map((id) => {
              const g = goalOf(id)
              const kcal = sumUp(todayRows.filter((m) => m.user_id === id)).kcal
              const p = id === user.id ? profile : partner
              const pct = g ? kcal / g.kcal : 0
              return (
                <button key={id} type="button" className="food-card food-couple-card" onClick={() => setWhose(id === user.id ? 'me' : 'them')}>
                  <Ring size={92} stroke={8} pct={pct} color={id === user.id ? 'var(--me)' : 'var(--her)'} label={`${p?.name ?? ''}吃了 ${kcalText(kcal)} kcal`}>
                    <Avatar url={p?.avatar_url} name={p?.name} size={52} />
                  </Ring>
                  <span className="food-num food-couple-kcal">
                    {kcalText(kcal)}
                    {g && <span className="food-unit"> / {kcalText(g.kcal)}</span>}
                  </span>
                  <span className="food-muted food-small">
                    {g ? (g.kcal - kcal >= 0 ? `还可以吃 ${kcalText(g.kcal - kcal)}` : `超过 ${kcalText(kcal - g.kcal)}`) : '还没设目标'}
                  </span>
                </button>
              )
            })}
          </div>

          <h2 className="food-section">
            今天吃了什么
            {todayGroups.length > 0 && <span className="food-muted food-small">{todayGroups.length} 餐</span>}
          </h2>
          {meals !== null && todayGroups.length === 0 ? (
            <div className="gfx-empty">
              <Knot width={96} />
              今天还没有人记
            </div>
          ) : (
            <ul className="food-wall">
              {todayGroups.map((g, i) => (
                <li
                  key={g.key}
                  className={`food-polaroid-row${g.user_id === couple[0] ? '' : ' is-right'}`}
                  style={{ '--tilt': `${i % 2 ? 1.2 : -1.2}deg` }}
                  data-vanish={`meal-${g.key}`}
                >
                  <div className="food-polaroid">
                    {/* 有照片:点一下全屏看整张 */}
                    {g.photo_path && photoUrls[g.photo_path] ? (
                      <button type="button" className="food-polaroid-photo is-zoom" onClick={() => setBigPhoto(photoUrls[g.photo_path])} aria-label={`看 ${g.name} 的大图`}>
                        <img src={photoUrls[g.photo_path]} alt="" loading="lazy" />
                      </button>
                    ) : (
                      <div className="food-polaroid-photo" />
                    )}
                    <span className="food-polaroid-text">
                      <span className="food-polaroid-name">{g.name}</span>
                      <span className="food-num">{kcalText(g.kcal)}</span>
                    </span>
                  </div>
                  <span className="food-muted food-small food-polaroid-meta">
                    {nameOf(g.user_id)} · {timeLabel(g.eaten_at)}
                    {together.has(g.key) && ' · 一起吃的'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          {/* 这个星期:每天一个小圈,看得出哪几天有达标 */}
          <div className="food-week" aria-label="这个星期">
            {week.map((d) => (
              <span key={d.day} className={`food-day${d.isToday ? ' is-today' : d.pct >= 0.9 ? ' is-full' : d.pct > 0 ? ' is-some' : ''}`}>
                <span className="food-day-w">{d.weekday}</span>
                <span className="food-day-n">{d.date}</span>
              </span>
            ))}
          </div>

          {/* 今天:还可以吃多少 + 大圆环 */}
          <section className="food-card food-summary">
            <span className="food-summary-text">
              <span className="food-muted food-small">{goal ? (left >= 0 ? '还可以吃' : '超过了') : '今天吃了'}</span>
              <span className="food-num food-big">{kcalText(goal ? Math.abs(left) : total.kcal)}</span>
              <span className="food-muted food-small">
                {goal ? `吃了 ${kcalText(total.kcal)} · 目标 ${kcalText(goal.kcal)} kcal` : 'kcal'}
              </span>
            </span>
            {goal && <Ring size={112} stroke={12} pct={total.kcal / goal.kcal} color="var(--primary)" label={`吃了目标的 ${Math.round((total.kcal / goal.kcal) * 100)}%`} />}
          </section>

          {/* 三大营养素:各一个小圆环 */}
          <div className="food-macros">
            {MACROS.map((m) => (
              <div key={m.key} className="food-card food-macro">
                <Ring size={56} stroke={6} pct={goal ? total[m.key] / goal[m.key] : 0} color={m.color} label={`${m.label} ${Math.round(total[m.key])} 克`} />
                <span className="food-num food-macro-value">
                  {Math.round(total[m.key])}
                  <span className="food-unit">{goal ? ` / ${goal[m.key]}g` : 'g'}</span>
                </span>
                <span className="food-muted food-small">{m.label}</span>
              </div>
            ))}
          </div>

          {isMe && !myGoal && (
            <button className="food-set-goal" onClick={openGoal}>
              设定每日目标
            </button>
          )}

          <h2 className="food-section">
            今天吃的
            {list.length > 0 && <span className="food-muted food-small">{list.length} 餐</span>}
          </h2>
          {meals !== null && list.length === 0 ? (
            <div className="gfx-empty">
              <Knot width={96} />
              {isMe ? '今天还没记' : `${partnerName ?? 'ta'}今天还没记`}
            </div>
          ) : (
            <ul className="food-list">
              {list.map((g) => (
                <li key={g.key} className="food-card food-meal" data-vanish={`meal-${g.key}`}>
                  {/* 有照片:点一下全屏看整张 */}
                  {g.photo_path && photoUrls[g.photo_path] ? (
                    <button type="button" className="food-meal-photo is-zoom" onClick={() => setBigPhoto(photoUrls[g.photo_path])} aria-label={`看 ${g.name} 的大图`}>
                      <img src={photoUrls[g.photo_path]} alt="" loading="lazy" />
                    </button>
                  ) : (
                    <span className="food-meal-photo" />
                  )}
                  <span className="food-meal-body">
                    <span className="food-meal-top">
                      <span className="food-meal-name">{g.name}</span>
                      <span className="food-muted food-small">{timeLabel(g.eaten_at)}</span>
                    </span>
                    <span className="food-num food-meal-kcal">
                      {kcalText(g.kcal)} <span className="food-unit">kcal</span>
                    </span>
                    <span className="food-meal-macros">
                      {MACROS.map((m) => (
                        <span key={m.key}>
                          <span className="food-dot" style={{ background: m.color }} aria-hidden="true" />
                          {m.label} {Math.round(g[m.key])}g
                        </span>
                      ))}
                    </span>
                  </span>
                  {g.user_id === user.id && (
                    <button className="food-x" onClick={() => removeMeal(g)} aria-label={`删掉 ${g.name}`}>
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M2 2l10 10M12 2L2 12" />
                      </svg>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* 拍一餐(看自己或我们的餐桌时)。不加 capture:iPhone 会让你选"拍照"或"照片图库" */}
      {whose !== 'them' && (
        <>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleFile} />
          <button className="fab food-shoot" onClick={() => fileInput.current.click()} aria-label="拍一餐">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
            </svg>
          </button>
        </>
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
              {review.items.length > 0 && (
                <>
                  {/* 这一餐大约多少,吃完还剩多少 */}
                  <div className="food-result-head">
                    <span className="food-result-total">
                      <span className="food-muted food-small">这一餐大约</span>
                      <span className="food-num food-big">
                        {kcalText(reviewTotal.kcal)}
                        <span className="food-unit"> kcal</span>
                      </span>
                    </span>
                    {myGoal && (
                      <span className="food-result-left">
                        <span className="food-muted food-small">{left - reviewTotal.kcal >= 0 ? '吃完还可以吃' : '吃完会超过'}</span>
                        <strong>{kcalText(Math.abs(left - reviewTotal.kcal))} kcal</strong>
                      </span>
                    )}
                  </div>
                  <div className="food-result-macros">
                    {MACROS.map((m) => (
                      <span key={m.key} className={`food-chip is-${m.key}`}>
                        <span className="food-small">{m.label}</span>
                        <span className="food-num">{Math.round(reviewTotal[m.key])}g</span>
                      </span>
                    ))}
                  </div>
                </>
              )}
              <ul className="food-items">
                {review.items.map((item) => (
                  <li key={item.key} className="food-item">
                    <div className="food-item-top">
                      <input
                        className="food-item-name"
                        value={item.name}
                        aria-label="食物名字"
                        onChange={(e) => setItems((items) => items.map((x) => (x.key === item.key ? { ...x, name: e.target.value } : x)))}
                      />
                      <span className="food-num food-item-kcal">{kcalText(item.kcal)} kcal</span>
                      <button className="food-x" onClick={() => setItems((items) => items.filter((x) => x.key !== item.key))} aria-label={`拿掉 ${item.name}`}>
                        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <path d="M2 2l10 10M12 2L2 12" />
                        </svg>
                      </button>
                    </div>
                    <div className="food-item-bottom">
                      {/* 几份:按 AI 估的份量点就好;要精准再改克数 */}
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
                              aria-label={`${p.label} 份`}
                              className={`food-portion${on ? ' is-on' : ''}`}
                              onClick={() => setItems((items) => items.map((x) => (x.key === item.key ? scaleItem(x, grams) : x)))}
                            >
                              {p.label}
                            </button>
                          )
                        })}
                      </div>
                      <label className="food-grams">
                        <input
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
                    </div>
                  </li>
                ))}
              </ul>
              {review.items.length > 0 && (
                <MealExpense
                  value={review.expense}
                  onChange={(expense) => setReview((r) => ({ ...r, expense }))}
                  disabled={review.status === 'saving'}
                />
              )}
              {review.error && <p className="sheet-error" role="alert">{review.error}</p>}
              <div className="food-result-actions">
                <button
                  className="sheet-secondary"
                  onClick={() => setReview((r) => ({ ...r, status: 'ready', items: [], error: '' }))}
                  disabled={review.status === 'saving'}
                >
                  重新估
                </button>
                <button className="sheet-primary" onClick={saveMeal} disabled={review.status === 'saving' || review.items.length === 0}>
                  {review.status === 'saving'
                    ? '存着…'
                    : toCents(review.expense.amount) > 0
                      ? `记下来 · RM ${review.expense.amount}`
                      : '记下来'}
                </button>
              </div>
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
                <p className="food-num food-big">
                  {goalResult.kcal.toLocaleString('en-US')}
                  <span className="food-unit"> kcal / 天</span>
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
      {/* 全屏看照片:整张都看得到(不裁切),点任何地方关掉 */}
      {bigPhoto &&
        createPortal(
          <div className="wish-viewer" role="dialog" aria-modal="true" aria-label="大图" onClick={() => setBigPhoto(null)}>
            <img src={bigPhoto} alt="" />
            <button className="wish-viewer-close" aria-label="关闭" onClick={() => setBigPhoto(null)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Food
