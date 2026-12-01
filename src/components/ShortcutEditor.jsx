import { useState } from 'react'
import Sheet from './Sheet'
import { haptic } from '../lib/haptic'
import './ShortcutEditor.css'

// 自己排快捷入口的面板(首页那一排、「更多」上面四张大卡片都用这一个)
// 点一格 = 选 / 取消;选了的格子角落写着第几个(就是排出来的顺序)
//   title     面板标题
//   groups    [{ title, items: [{ id, title, icon }] }] 可以选的,分组排
//   value     现在选了的 id(有顺序)
//   max       最多几个;exact = 一定要刚好 max 个才能存(四张大卡片)
//   defaults  "恢复默认"用的清单
//   onSave(清单) → 回传错误信息或 null
function ShortcutEditor({ title, groups, value, max, exact = false, defaults, onSave, onClose }) {
  const [picked, setPicked] = useState(value)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const full = picked.length >= max
  const ready = exact ? picked.length === max : picked.length > 0

  function toggle(id) {
    setError('')
    if (picked.includes(id)) {
      setPicked(picked.filter((x) => x !== id))
    } else if (!full) {
      haptic()
      setPicked([...picked, id])
    }
  }

  async function save() {
    setSaving(true)
    const err = await onSave(picked)
    setSaving(false)
    if (err) setError(err)
    else onClose()
  }

  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

  return (
    <Sheet title={title} onClose={onClose} className="shortcut-sheet">
      <p className="shortcut-count" aria-live="polite">
        {picked.length} / {max}
      </p>

      {groups.map((group) => (
        <section key={group.title} className="shortcut-group">
          <h3 className="shortcut-group-title">{group.title}</h3>
          <div className="shortcut-grid">
            {group.items.map((item) => {
              const n = picked.indexOf(item.id) + 1
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`shortcut-tile${n ? ' is-on' : ''}`}
                  aria-pressed={n > 0}
                  disabled={!n && full}
                  onClick={() => toggle(item.id)}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={item.icon} />
                  </svg>
                  <span className="shortcut-tile-title">{item.title}</span>
                  {n > 0 && <span className="shortcut-tile-order" aria-hidden="true">{n}</span>}
                </button>
              )
            })}
          </div>
        </section>
      ))}

      {error && <p className="shortcut-error" role="alert">{error}</p>}

      <div className="shortcut-actions">
        <button type="button" className="shortcut-reset" disabled={same(picked, defaults)} onClick={() => setPicked(defaults)}>
          恢复默认
        </button>
        <button type="button" className="sheet-primary" disabled={!ready || saving || same(picked, value)} onClick={save}>
          好了
        </button>
      </div>
    </Sheet>
  )
}

export default ShortcutEditor
