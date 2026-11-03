import { useRef, useState } from 'react'
import { resizeImage } from '../lib/image'
import { estimatePhoto, saveMeal, sumUp } from '../lib/meals'

const round1 = (n) => Math.round(n * 10) / 10

// 改了克数:卡路里和三大营养素按比例跟着变(以 AI 原本估的那份为基准)
function scaleItem(item, grams) {
  const { base } = item
  const ratio = base.grams > 0 ? grams / base.grams : 1
  return {
    ...item,
    grams,
    kcal: round1(base.kcal * ratio),
    protein: round1(base.protein * ratio),
    carbs: round1(base.carbs * ratio),
    fat: round1(base.fat * ratio),
  }
}

// 拍照 / 选照片 → 估算 → 改克数 → 存起来
export default function Estimator({ onSaved }) {
  const fileInput = useRef(null)
  const [status, setStatus] = useState('idle') // idle 等照片 / working 估算中 / review 看结果 / saving 存着
  const [preview, setPreview] = useState(null) // 缩小后的照片(给自己看)
  const [items, setItems] = useState([])
  const [error, setError] = useState('')

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // 清掉,下次选同一张也会触发
    if (!file) return
    setError('')
    setStatus('working')
    try {
      const photo = await resizeImage(file)
      setPreview(photo.preview)
      const result = await estimatePhoto(photo)
      // 每一样记住 AI 原本估的数字(base),改克数时按比例算
      setItems(result.items.map((item, i) => ({ ...item, key: i, base: { ...item } })))
      setStatus('review')
    } catch (err) {
      setError(err.message)
      setStatus('idle')
    }
  }

  function setGrams(key, value) {
    const grams = Math.max(0, Number(value) || 0)
    setItems((list) => list.map((item) => (item.key === key ? scaleItem(item, grams) : item)))
  }

  function setName(key, name) {
    setItems((list) => list.map((item) => (item.key === key ? { ...item, name } : item)))
  }

  function removeItem(key) {
    setItems((list) => list.filter((item) => item.key !== key))
  }

  function reset() {
    setStatus('idle')
    setPreview(null)
    setItems([])
  }

  async function save() {
    setStatus('saving')
    try {
      await saveMeal(items.map((item) => ({ ...item, name: item.name.trim() || 'Food' })))
      reset()
      onSaved()
    } catch (err) {
      setError(err.message)
      setStatus('review')
    }
  }

  const total = sumUp(items)

  return (
    <section className="card">
      {/* 不加 capture:iPhone 会让你选"拍照"或"照片图库" */}
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleFile} />

      {status === 'idle' && (
        <button className="primary big" onClick={() => fileInput.current.click()}>
          拍照 / 选照片
        </button>
      )}

      {preview && <img className="preview" src={preview} alt="" />}

      {status === 'working' && <p className="muted center">正在看这是什么…</p>}

      {(status === 'review' || status === 'saving') && (
        <>
          {items.length === 0 ? (
            <p className="muted center">没有认出食物,换一张试试</p>
          ) : (
            <ul className="items">
              {items.map((item) => (
                <li key={item.key} className="item">
                  <div className="item-top">
                    <input
                      className="item-name"
                      value={item.name}
                      aria-label="食物名字"
                      onChange={(e) => setName(item.key, e.target.value)}
                    />
                    <button className="icon" onClick={() => removeItem(item.key)} aria-label={`拿掉 ${item.name}`}>
                      ×
                    </button>
                  </div>
                  <div className="item-bottom">
                    <label className="grams">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        value={item.grams}
                        aria-label={`${item.name} 的克数`}
                        onChange={(e) => setGrams(item.key, e.target.value)}
                      />
                      g
                    </label>
                    <span className="macros">
                      <strong>{Math.round(item.kcal)} kcal</strong> · 蛋白质 {round1(item.protein)}g · 碳水 {round1(item.carbs)}g · 脂肪{' '}
                      {round1(item.fat)}g
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {items.length > 0 && <p className="total">这一餐 {Math.round(total.kcal)} kcal</p>}

          <div className="row">
            <button className="secondary" onClick={reset} disabled={status === 'saving'}>
              取消
            </button>
            <button className="primary" onClick={save} disabled={status === 'saving' || items.length === 0}>
              {status === 'saving' ? '存着…' : '存起来'}
            </button>
          </div>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  )
}
