import { planStats, allTopics } from '../lib/storage.js'
import { daysUntil, formatDate } from '../lib/api.js'

export default function Dashboard({ state, setView, activePlan, lmStatus }) {
  const stats = activePlan ? planStats(activePlan.plan, state.doneTopics) : null
  const topics = activePlan ? allTopics(activePlan.plan) : []
  const nextTopics = topics.filter((t) => !state.doneTopics[t.id]).slice(0, 4)
  const left = activePlan?.deadline ? daysUntil(activePlan.deadline) : null

  return (
    <div>
      <div className="grid grid-4 mb anim-in">
        <div className="card hoverable">
          <div className="stat-num">{activePlan ? stats.total : 0}</div>
          <div className="stat-label">Тем в плане</div>
        </div>
        <div className="card hoverable">
          <div className="stat-num" style={{ color: 'var(--accent)' }}>{activePlan ? stats.pct + '%' : '0%'}</div>
          <div className="stat-label">Выучено</div>
        </div>
        <div className="card hoverable">
          <div className="stat-num">{left ?? '—'}</div>
          <div className="stat-label">Дней до экзамена</div>
        </div>
        <div className="card hoverable">
          <div className="stat-num">{state.streak.count}</div>
          <div className="stat-label">Дней подряд 🔥</div>
        </div>
      </div>

      {!activePlan ? (
        <div className="card anim-in anim-in-1" style={{ textAlign: 'center', padding: '56px 28px' }}>
          <div style={{ fontSize: 56, marginBottom: 16 }}>🎓</div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginBottom: 10 }}>Начни подготовку за 1 минуту</h2>
          <p className="muted" style={{ maxWidth: 520, margin: '0 auto 24px', lineHeight: 1.65 }}>
            Вставь билеты текстом, загрузи файл или сфотографируй конспект.
            Агент на LM Studio разложит всё по дням, подготовит мини-тесты и карточки.
          </p>
          <button className="btn btn-primary" onClick={() => setView('create')}>Создать план →</button>
          <div className="row" style={{ justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
            <span className="chip">📝 Текст билетов</span>
            <span className="chip">📎 PDF / DOCX / TXT</span>
            <span className="chip">📷 Фото конспекта</span>
          </div>
        </div>
      ) : (
        <div className="grid grid-2">
          <div className="card anim-in anim-in-1">
            <div className="row-between mb">
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>{activePlan.plan.subject}</h3>
              <span className="chip accent">{activePlan.plan.source === 'demo' ? 'демо-план' : 'LM Studio'}</span>
            </div>
            <p className="muted small mb" style={{ lineHeight: 1.6 }}>{activePlan.plan.summary}</p>
            <div className="progress mb"><div style={{ width: stats.pct + '%' }} /></div>
            <div className="row-between">
              <span className="muted small">{stats.done} из {stats.total} тем</span>
              <span className="muted small">{activePlan.deadline ? `Экзамен: ${formatDate(activePlan.deadline)}` : ''}</span>
            </div>
            <div className="row mt" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={() => setView('plan')}>Открыть план</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setView('quiz')}>Пройти тест</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setView('flashcards')}>Карточки</button>
            </div>
          </div>

          <div className="card anim-in anim-in-2">
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 17, marginBottom: 14 }}>Что дальше ⏭</h3>
            {nextTopics.length === 0 ? (
              <p className="muted">Все темы выучены. Повтори и пройди тесты! 🎉</p>
            ) : (
              nextTopics.map((t) => (
                <div key={t.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>{t.title}</div>
                    <div className="muted small">День {t.day} · {t.estimatedMinutes || 30} мин</div>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => setView('learn')}>Учить</button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="card mt anim-in anim-in-3">
        <div className="row-between">
          <div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 6 }}>Как это работает</h3>
            <p className="muted small" style={{ lineHeight: 1.65, maxWidth: 640 }}>
              1. Загрузи материал → 2. Агент делит его на темы и дни под твой лимит минут →
              3. Учи по дням, проходи мини-тесты и повторяй карточками (интервальные повторения).
            </p>
          </div>
          <span className={`chip ${lmStatus?.connected ? 'green' : ''}`}>
            {lmStatus?.connected ? `● LM Studio: ${lmStatus.model || 'ok'}` : '● Демо-режим без LM Studio'}
          </span>
        </div>
      </div>
    </div>
  )
}
