import { useState } from 'react'
import { api } from '../lib/api.js'
import { allTopics } from '../lib/storage.js'

export default function LearnView({ activePlan, doneTopics, toggleTopic, selectedTopic, setSelectedTopic }) {
  const [explanation, setExplanation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const topics = activePlan ? allTopics(activePlan.plan) : []
  const topic = selectedTopic || topics.find((t) => !doneTopics[t.id]) || topics[0]

  async function explain() {
    if (!topic) return
    setBusy(true); setError('')
    try {
      const data = await api.explain({ topicTitle: topic.title, description: topic.description, keyPoints: topic.keyPoints })
      setExplanation(data.explanation)
    } catch (e) { setError(e.message) }
    setBusy(false)
  }

  if (!activePlan) {
    return <div className="empty card"><div className="big">◎</div><h3>Сначала создай план</h3><p>Темы для учёбы появятся здесь.</p></div>
  }

  return (
    <div className="grid" style={{ gridTemplateColumns: '320px 1fr', alignItems: 'start' }} id="learn-grid">
      <div className="card anim-in" style={{ padding: 16 }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 14, marginBottom: 12 }}>Темы</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '70vh', overflowY: 'auto' }}>
          {topics.map((t) => (
            <button
              key={t.id}
              className={`nav-item ${topic?.id === t.id ? 'active' : ''}`}
              onClick={() => { setSelectedTopic(t); setExplanation(null) }}
              style={{ fontSize: 13.5, padding: '10px 12px' }}
            >
              <span>{doneTopics[t.id] ? '✓' : '○'}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card anim-in anim-in-1">
        {topic ? (
          <>
            <div className="row-between mb">
              <div>
                <span className="chip accent">День {topic.day}</span>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 21, marginTop: 10 }}>{topic.title}</h2>
              </div>
              <span className={`diff diff-${topic.difficulty || 3}`}>Сложность {topic.difficulty || 3}/5</span>
            </div>

            <p className="muted" style={{ lineHeight: 1.7, marginBottom: 16 }}>{topic.description}</p>

            <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>КЛЮЧЕВЫЕ ПУНКТЫ</div>
            <ul className="keypoints mb">{(topic.keyPoints || []).map((p, i) => <li key={i}>{p}</li>)}</ul>

            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={explain} disabled={busy}>
                {busy ? <><span className="spinner" /> Объясняю…</> : '✦ Объясни проще (ИИ)'}
              </button>
              <button className={`btn btn-sm ${doneTopics[topic.id] ? 'btn-ghost' : 'btn-primary'}`} onClick={() => toggleTopic(topic.id)}>
                {doneTopics[topic.id] ? '↩ Вернуть в учёбу' : '✓ Я выучил(а)'}
              </button>
            </div>

            {error && <div className="toast err" style={{ position: 'static', marginTop: 14 }}>⚠ {error}</div>}

            {explanation && (
              <div className="mt anim-in" style={{ borderTop: '1px solid var(--border)', paddingTop: 20 }}>
                <div className="card" style={{ background: 'var(--bg-2)', marginBottom: 14 }}>
                  <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>ПРОСТЫМИ СЛОВАМИ</div>
                  <p style={{ lineHeight: 1.7 }}>{explanation.short}</p>
                </div>
                <div className="card" style={{ background: 'var(--bg-2)', marginBottom: 14 }}>
                  <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>ПОДРОБНО</div>
                  <p style={{ lineHeight: 1.7 }}>{explanation.detailed}</p>
                </div>
                <div className="grid grid-2" style={{ gap: 14 }}>
                  <div className="card" style={{ background: 'var(--bg-2)' }}>
                    <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>ПРИМЕРЫ</div>
                    <ul className="keypoints">{(explanation.examples || []).map((e, i) => <li key={i}>{e}</li>)}</ul>
                  </div>
                  <div className="card" style={{ background: 'var(--bg-2)' }}>
                    <div className="muted small" style={{ fontWeight: 700, marginBottom: 8 }}>ЗАПОМИНАЛКА</div>
                    <p style={{ lineHeight: 1.65 }}>{explanation.mnemonic}</p>
                    <div className="muted small" style={{ fontWeight: 700, margin: '14px 0 8px' }}>ТИПИЧНЫЕ ОШИБКИ</div>
                    <ul className="keypoints">{(explanation.commonMistakes || []).map((e, i) => <li key={i}>{e}</li>)}</ul>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : <p className="muted">Выбери тему слева.</p>}
      </div>
    </div>
  )
}
