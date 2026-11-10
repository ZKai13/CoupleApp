import { createPortal } from 'react-dom'

// 从下面滑上来的面板(样式在 UserMenu.css 的 .sheet,TopNav 一定会载入)
// 点灰色背景或右上角 × 关掉
function Sheet({ title, onClose, children, className = '' }) {
  return createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <div className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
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

export default Sheet
