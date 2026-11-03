import { useState } from 'react'
import { ACTIVITY_LEVELS, calculateTargets } from '../../shared/targets.js'

const GOALS = { gain: '增肌', lose: '减脂', maintain: '维持' }

// 问身体资料和目标 → 算每天该吃多少 → 存起来(存在这台手机上)
export default function Setup({ profile, onSave, onCancel }) {
  const [form, setForm] = useState(
    profile ?? { sex: 'male', age: '', heightCm: '', weightKg: '', targetKg: '', activity: 'moderate', pace: 'slow' },
  )
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  // 表单的字是文字,算之前变成数字;填得不完整或不合理就先不算
  let result = null
  let problem = ''
  const ready = ['age', 'heightCm', 'weightKg', 'targetKg'].every((k) => String(form[k]).trim() !== '')
  if (ready) {
    try {
      result = calculateTargets({
        ...form,
        age: Number(form.age),
        heightCm: Number(form.heightCm),
        weightKg: Number(form.weightKg),
        targetKg: Number(form.targetKg),
      })
    } catch (err) {
      problem = err.message
    }
  }

  return (
    <section className="card">
      <h2>每天该吃多少</h2>

      <div className="segmented" role="radiogroup" aria-label="性别">
        {[
          ['male', '男'],
          ['female', '女'],
        ].map(([value, label]) => (
          <button key={value} role="radio" aria-checked={form.sex === value} className={form.sex === value ? 'is-on' : ''} onClick={() => setForm({ ...form, sex: value })}>
            {label}
          </button>
        ))}
      </div>

      <div className="fields">
        <label>
          年龄
          <input type="number" inputMode="numeric" value={form.age} onChange={set('age')} />
        </label>
        <label>
          身高 cm
          <input type="number" inputMode="decimal" value={form.heightCm} onChange={set('heightCm')} />
        </label>
        <label>
          现在体重 kg
          <input type="number" inputMode="decimal" value={form.weightKg} onChange={set('weightKg')} />
        </label>
        <label>
          目标体重 kg
          <input type="number" inputMode="decimal" value={form.targetKg} onChange={set('targetKg')} />
        </label>
      </div>

      <label className="full">
        活动量
        <select value={form.activity} onChange={set('activity')}>
          {ACTIVITY_LEVELS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </label>

      <div className="segmented" role="radiogroup" aria-label="速度">
        {[
          ['slow', '慢慢来'],
          ['normal', '正常'],
        ].map(([value, label]) => (
          <button key={value} role="radio" aria-checked={form.pace === value} className={form.pace === value ? 'is-on' : ''} onClick={() => setForm({ ...form, pace: value })}>
            {label}
          </button>
        ))}
      </div>

      {problem && <p className="error">{problem}</p>}

      {result && (
        <div className="result">
          <p className="muted">
            {GOALS[result.goal]} · 一天总消耗 {result.tdee} kcal
            {result.goal !== 'maintain' && ` · 每周约 ${result.weeklyKg} kg,大约 ${result.weeks} 周`}
          </p>
          <p className="big-number">
            {result.kcal}
            <span className="unit"> kcal / 天</span>
          </p>
          <p>
            蛋白质 {result.protein}g · 碳水 {result.carbs}g · 脂肪 {result.fat}g
          </p>
          <p className="muted small">照着吃 2~3 周,看体重变化再加减 100~200 kcal</p>
        </div>
      )}

      <div className="row">
        {onCancel && (
          <button className="secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button className="primary" disabled={!result} onClick={() => onSave(form, result)}>
          用这个目标
        </button>
      </div>
    </section>
  )
}
