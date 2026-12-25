import { useState } from 'react'

export default function FlashcardsView({ activePlan, flashProgress, setFlash }) {
  const [idx, setIdx] = useState(0)
  const [flipped, setFlipped] = useState(false)

  const cards = activePlan?.plan?.flashcards || []
  const card = cards[idx]

  function rate(grade) {
    // grade: again(0) hard(1) good(2) easy(3) — упрощённый интервал
    const prev = flashProgress[idx] || { ease: 2.5, reps: 0, interval: 0 }
    const reps = prev.reps + 1
    let interval = 1
    if (grade === 0) interval = 0
    else if (grade === 1) interval = Math.max(1, Math.round((prev.interval || 1) * 0.8))
    else if (grade === 2) interval = Math.max(1, (prev.interval || 1) * 2)
    else interval = Math.max(2, (prev.interval || 1) * 3)
    setFlash(idx, { ease: prev.ease, reps, interval, grade })
    setFlipped(false)
    setIdx((idx + 1) % cards.length)
  }

  if (!activePlan) {
    return <div className="empty card"><div className="big">▦</div><h3>Карточек пока нет</h3><p>Создай план — агент сделает карточки для повторения.</p></div>
  }
  if (cards.length === 0) {
    return <div className="empty card"><div className="big">▦</div><h3>В этом плане нет карточек</h3><p>Перегенерируй план или учи по темам.</p></div>
  }

  const learned = Object.keys(flashProgress).length

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="row-between mb anim-in">
        <span className="chip accent">Карточка {idx + 1} из {cards.length}</span>
        <span className="chip">Повторено: {learned}</span>
      </div>

      <div className={`flashcard ${flipped ? 'flipped' : ''} anim-in`} onClick={() => setFlipped(!flipped)}>
        <div className="flash-inner">
          <div className="flash-face flash-front">
            <span className="chip">Вопрос · нажми, чтобы перевернуть</span>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: 20, lineHeight: 1.5 }}>{card.front}</p>
          </div>
          <div className="flash-face flash-back">
            <span className="chip accent">Ответ</span>
            <p style={{ fontSize: 18, lineHeight: 1.65 }}>{card.back}</p>
          </div>
        </div>
      </div>

      <div className="row mt" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-danger btn-sm" onClick={() => rate(0)}>↩ Снова</button>
        <button className="btn btn-ghost btn-sm" onClick={() => rate(1)}>Трудно</button>
        <button className="btn btn-primary btn-sm" onClick={() => rate(2)}>✓ Знаю</button>
        <button className="btn btn-ghost btn-sm" onClick={() => rate(3)}>Легко ⚡</button>
      </div>
      <p className="muted small" style={{ textAlign: 'center', marginTop: 14 }}>
        Интервальные повторения: трудные карточки возвращаются чаще.
      </p>
    </div>
  )
}
