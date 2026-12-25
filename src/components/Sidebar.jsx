export default function Sidebar({ view, setView, open, onClose, lmStatus, planCount }) {
  const items = [
    { id: 'dashboard', icon: '◈', label: 'Главная' },
    { id: 'create', icon: '✦', label: 'Новый план' },
    { id: 'plan', icon: '▤', label: 'План по дням', badge: planCount || null },
    { id: 'learn', icon: '◎', label: 'Учеба' },
    { id: 'quiz', icon: '✓', label: 'Мини-тесты' },
    { id: 'flashcards', icon: '▦', label: 'Карточки' },
    { id: 'progress', icon: '↗', label: 'Прогресс' },
  ]
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-mark">D</div>
        <div>
          <div className="brand-name">DZ</div>
          <div className="brand-sub">Агент подготовки</div>
        </div>
      </div>

      <nav>
        {items.map((it) => (
          <button
            key={it.id}
            className={`nav-item ${view === it.id ? 'active' : ''}`}
            onClick={() => { setView(it.id); onClose() }}
          >
            <span className="ico">{it.icon}</span>
            {it.label}
            {it.badge ? <span className="badge">{it.badge}</span> : null}
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="status-pill">
          <span className={`dot ${lmStatus?.connected ? 'on' : 'demo'}`} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {lmStatus?.connected ? 'LM Studio подключён' : 'Демо-режим'}
            </div>
            <div className="muted small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lmStatus?.connected ? (lmStatus.model || 'локальная модель') : 'запусти LM Studio на :1234'}
            </div>
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 12, lineHeight: 1.5 }}>
          ИИ распределяет билеты по дням, готовит тесты и карточки.
        </p>
      </div>
    </aside>
  )
}
