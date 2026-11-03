import { deleteMeal, sumUp } from '../lib/meals'

// 一条进度:已吃 / 目标(没有目标就只显示已吃)
function Bar({ label, value, target, unit }) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0
  return (
    <div className="bar">
      <div className="bar-text">
        <span>{label}</span>
        <span>
          {Math.round(value)}
          {target ? ` / ${target}` : ''} {unit}
        </span>
      </div>
      {target > 0 && (
        <div className="bar-track">
          <div className={`bar-fill${value > target ? ' is-over' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}

// 今天:总共吃了多少(和目标比)、吃了哪些
export default function Today({ meals, targets, onChanged }) {
  const total = sumUp(meals)
  const left = targets ? targets.kcal - Math.round(total.kcal) : null

  async function remove(id) {
    try {
      await deleteMeal(id)
    } finally {
      onChanged()
    }
  }

  return (
    <>
      <section className="card">
        <p className="muted">今天</p>
        <p className="big-number">
          {Math.round(total.kcal)}
          <span className="unit">{targets ? ` / ${targets.kcal} kcal` : ' kcal'}</span>
        </p>
        {left !== null && <p className="muted">{left >= 0 ? `还可以吃 ${left} kcal` : `超过 ${-left} kcal`}</p>}
        <Bar label="卡路里" value={total.kcal} target={targets?.kcal} unit="kcal" />
        <Bar label="蛋白质" value={total.protein} target={targets?.protein} unit="g" />
        <Bar label="碳水" value={total.carbs} target={targets?.carbs} unit="g" />
        <Bar label="脂肪" value={total.fat} target={targets?.fat} unit="g" />
      </section>

      {meals.length > 0 && (
        <section className="card">
          <ul className="meals">
            {meals.map((m) => (
              <li key={m.id} className="meal">
                <span className="meal-time">
                  {new Date(m.eaten_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="meal-name">
                  {m.name}
                  <span className="muted small">
                    {' '}
                    {Math.round(m.grams)}g · 蛋白质 {Math.round(m.protein)}g
                  </span>
                </span>
                <span className="meal-kcal">{Math.round(m.kcal)}</span>
                <button className="icon" onClick={() => remove(m.id)} aria-label={`删掉 ${m.name}`}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
