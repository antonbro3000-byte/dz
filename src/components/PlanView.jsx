import { useState } from 'react'
import { formatDate } from '../lib/api.js'

export default function PlanView({ activePlan, doneTopics, toggleTopic, onLearn, onQuiz }) {
  const [openDay, setOpenDay] = useState(1)
  if (!activePlan) {
    return (
      <div className="empty card">
        <div className="big">▤</div>
        <h3>План пока пуст</h3>
        <p>Создай первый план — и он появится здесь по дням.</p>
      </div>
    )
  }
  const { plan } = activePlan
  return (
    <div>
      <div className="card mb anim-in">
        <div className="row-between">
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>{plan.subject}</h2>
            <p className="muted small mt" style={{ lineHeight: 1.6 }}>{plan.summary}</p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <span className="chip accent">{plan.totalDays} дн.</span>
            {activePlan.deadline && <span className="chip">Экзамен: {formatDate(activePlan.deadline)}</span>}
            <span className="chip">{activePlan.minutesPerDay} мин/день</span>
          </div>
        </div>
      </div>

      {plan.days.map((day, i) => {
        const dayDone = (day.topics || []).every((t) => doneTopics[t.id]) && day.topics?.length
        const isOpen = openDay === day.day
        return (
          <div key={day.day} className={`card day-card anim-in anim-in-${(i % 4) + 1}`}>
            <div className="day-head">
              <div className={`day-num ${dayDone ? 'done' : ''}`}>{dayDone ? '✓' : day.day}</div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{day.title}</div>
                <div className="muted small">{day.minutes} мин · {(day.topics || []).length} тем</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setOpenDay(isOpen ? null : day.day)}>
                {isOpen ? 'Свернуть' : 'Развернуть'}
              </button>
            </div>

            {isOpen && (
              <div>
                {(day.topics || []).map((t) => {
                  const done = !!doneTopics[t.id]
                  return (
                    <div key={t.id} className={`topic-row ${done ? 'done' : ''}`} onClick={() => onLearn(t)}>
                      <button
                        className={`topic-check ${done ? 'checked' : ''}`}
                        onClick={(e) => { e.stopPropagation(); toggleTopic(t.id) }}
                        title="Отметить выученной"
                      >✓</button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>{t.title}</div>
                        <div className="muted small" style={{ lineHeight: 1.55 }}>{t.description}</div>
                        <div className="row mt" style={{ gap: 8, flexWrap: 'wrap' }}>
                          <span className={`diff diff-${t.difficulty || 3}`}>Сложность {t.difficulty || 3}/5</span>
                          <span className="muted small">· {t.estimatedMinutes || 30} мин</span>
                        </div>
                      </div>
                      <span style={{ color: 'var(--muted)' }}>→</span>
                    </div>
                  )
                })}
                {day.tasks?.length > 0 && (
                  <div className="mt">
                    <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>ЗАДАНИЯ ДНЯ</div>
                    <ul className="keypoints">{day.tasks.map((t, j) => <li key={j}>{t}</li>)}</ul>
                  </div>
                )}
                <button className="btn btn-ghost btn-sm mt" onClick={() => onQuiz(day)}>✓ Тест по дню</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
