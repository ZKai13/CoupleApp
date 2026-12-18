import { getCategory } from '../lib/categories'
import { MEAL_CATEGORIES, MEAL_SPLITS } from '../lib/mealExpense'
import { PAYMENTS } from '../lib/payments'
import MoneyInput from './MoneyInput'
import CategoryIcon from './CategoryIcon'
import './MealExpense.css'

// 拍一餐面板里的"顺便记账"。value = { amount, category, split, payment },改了就整个交回给外面
function MealExpense({ value, onChange, disabled }) {
  const set = (key) => (v) => onChange({ ...value, [key]: v })
  const filled = Number(value.amount) > 0

  return (
    <fieldset className="meal-exp" disabled={disabled} aria-label="顺便记账">
      <div className="meal-exp-title" aria-hidden="true">
        顺便记账
        <span className="meal-exp-hint">不填就不记</span>
      </div>

      <label className="meal-exp-amount">
        <span className="meal-exp-rm">RM</span>
        <MoneyInput value={value.amount} onChange={set('amount')} placeholder="0.00" aria-label="这一餐多少钱" />
      </label>

      {/* 没填金额时下面几排先收起来:不记账的人不用看 */}
      {filled && (
        <div className="meal-exp-more">
          <div className="meal-exp-cats" role="radiogroup" aria-label="分类">
            {MEAL_CATEGORIES.map((v) => {
              const on = value.category === v
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`meal-exp-cat${on ? ' is-on' : ''}`}
                  onClick={() => set('category')(v)}
                >
                  <CategoryIcon value={v} size={18} />
                  {getCategory(v).label}
                </button>
              )
            })}
          </div>

          <div className="segmented" role="radiogroup" aria-label="怎么分">
            {MEAL_SPLITS.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={value.split === s.value}
                className={`segment${value.split === s.value ? ' is-on' : ''}`}
                onClick={() => set('split')(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="segmented" role="radiogroup" aria-label="用什么付">
            {PAYMENTS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="radio"
                aria-checked={value.payment === p.value}
                className={`segment${value.payment === p.value ? ' is-on' : ''}`}
                onClick={() => set('payment')(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  )
}

export default MealExpense
