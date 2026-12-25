import { planStats, allTopics } from '../lib/storage.js'

export default function ProgressView({ state, activePlan, plans, setActivePlanId, deletePlan }) {
  const stats = activePlan ? planStats(activePlan.plan, state.doneTopics) : null
  const topics = activePlan ? allTopics(activePlan.plan) : []
  const quizEntries = Object.entries(state.quizResults || {})

  return (
    <div>
      <div className="grid grid-3 mb anim-in">
        <div className="card hoverable">
          <div className="stat-num">{stats ? stats.pct + '%' : '0%'}</div>
          <div className="stat-label">Прогресс плана</div>
          <div className="progress mt"><div style={{ width: (stats?.pct || 0) + '%' }} /></div>
        </div>
        <div className="card hoverable">
          <div className="stat-num">{state.streak.count}</div>
          <div className="stat-label">Дней учёбы подряд</div>
        </div>
        <div className="card hoverable">
          <div className="stat-num">{quizEntries.length}</div>
          <div className="stat-label">Тестов пройдено</div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card anim-in anim-in-1">
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 14 }}>Мои планы</h3>
          {plans.length === 0 && <p className="muted small">Пока нет планов.</p>}
          {plans.map((p) => {
            const s = planStats(p.plan, state.doneTopics)
            const active = activePlan?.id === p.id
            return (
              <div key={p.id} className="row-between" style={{ padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800 }}>{p.plan.subject} {active && <span className="chip accent" style={{ marginLeft: 6 }}>активный</span>}</div>
                  <div className="muted small">{s.done}/{s.total} тем · {s.pct}%</div>
                </div>
                <div className="row">
                  {!active && <button className="btn btn-ghost btn-sm" onClick={() => setActivePlanId(p.id)}>Открыть</button>}
                  <button className="btn btn-danger btn-sm" onClick={() => deletePlan(p.id)}>✕</button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="card anim-in anim-in-2">
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 14 }}>Результаты тестов</h3>
          {quizEntries.length === 0 && <p className="muted small">Тестов пока не было. Загляни в «Мини-тесты».</p>}
          {quizEntries.map(([tid, r]) => {
            const t = topics.find((x) => x.id === tid)
            const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0
            return (
              <div key={tid} className="mb">
                <div className="row-between">
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{t?.title || tid}</span>
                  <span className="chip" style={{ color: pct >= 70 ? 'var(--green)' : 'var(--accent)' }}>{r.correct}/{r.total}</span>
                </div>
                <div className="progress mt" style={{ height: 7 }}><div style={{ width: pct + '%' }} /></div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
