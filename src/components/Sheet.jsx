import { createPortal } from 'react-dom'

// 从下面滑上来的面板(样式在 UserMenu.css 的 .sheet,TopNav 一定会载入)
// 点灰色背景或右上角 × 关掉;往下拉也会关(lib/sheetGestures.js 统一处理)。
// 所有面板都用这一个,改一次样子全部跟着变。
//   title   上面的标题(可以是文字或 JSX)
//   label   给读屏软件的名字;不写就用 title(title 不是纯文字时一定要写)
//   header  想要自己的标题列时传进来,会取代整个标题列;传 false 就不要标题列
//   closable  false = 不显示右上角 ×(例如一定要做决定的邀请)
//   role    一般是 dialog;要用户确认的(像删除)用 alertdialog
function Sheet({ title, label, onClose, children, className = '', header, closable = true, role = 'dialog' }) {
  return createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <div
        className={className ? `sheet ${className}` : 'sheet'}
        role={role}
        aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        onClick={(e) => e.stopPropagation()}
      >
        {header === undefined ? (
          <div className="sheet-header">
            <h2 className="sheet-title">{title}</h2>
            {closable && <SheetClose onClose={onClose} />}
          </div>
        ) : (
          header
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}

// 右上角的 ×(自己做标题列时也可以拿来用)
export function SheetClose({ onClose }) {
  return (
    <button className="sheet-close" onClick={onClose} aria-label="关闭">
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M2 2l10 10M12 2L2 12" />
      </svg>
    </button>
  )
}

export default Sheet
