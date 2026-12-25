import { useState, useEffect } from 'react'
import { api } from '../lib/api.js'
import { allTopics } from '../lib/storage.js'

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е']
const TYPE_LABELS = {
  'суть': 'Суть темы',
  'главное': 'Главное',
  'лишнее': 'Найди лишнее',
  'продолжение': 'Продолжи мысль',
  'определение': 'Определение',
}

export default function QuizView({ activePlan, saveQuizResult, quizDay, setQuizDay }) {
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [topicId, setTopicId] = useState('')
  const [nonce, setNonce] = useState(0)
  const [source, setSource] = useState('')

  const topics = activePlan ? allTopics(activePlan.plan) : []
  const preset = activePlan?.plan?.quizzes || []
  const pool = topics.flatMap((t) => t.keyPoints || [])

  async function startQuiz(tid, n = 0) {
    const t = topics.find((x) => x.id === tid)
    if (!t) return
    setBusy(true); setError('')
    const fromPlan = preset.find((q) => q.topicId === tid)
    if (fromPlan?.questions?.length && n === 0) {
      setQuiz(fromPlan); setAnswers({}); setChecked(false); setSource('plan'); setBusy(false); return
    }
    try {
      const data = await api.quiz({
        topicTitle: t.title,
        description: t.description,
        keyPoints: t.keyPoints,
        pool: pool.filter((p) => !(t.keyPoints || []).includes(p)),
        count: 5,
      })
      setQuiz(data.quiz); setAnswers({}); setChecked(false); setSource(data.source || '')
    } catch (e) { setError(e.message) }
    setBusy(false)
  }

  // Зашли из плана по дню — сразу запускаем тест по первой теме дня
  useEffect(() => {
    if (!quizDay?.topics?.length) return
    const tid = quizDay.topics[0].id
    setTopicId(tid)
    setNonce(0)
    startQuiz(tid, 0)
    setQuizDay(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizDay])

  function regenerate() {
    if (!topicId) return
    const n = nonce + 1
    setNonce(n)
    startQuiz(topicId, n)
  }

  function finish() {
    setChecked(true)
    const correct = quiz.questions.filter((q, i) => answers[i] === q.answerIndex).length
    saveQuizResult(quiz.topicId || topicId, correct, quiz.questions.length)
  }

  const correctCount = quiz ? quiz.questions.filter((q, i) => answers[i] === q.answerIndex).length : 0

  if (!activePlan) {
    return <div className="empty card"><div className="big">✓</div><h3>Тестов пока нет</h3><p>Создай план — агент подготовит мини-тесты.</p></div>
  }

  return (
    <div>
      <div className="card mb anim-in">
        <div className="row-between">
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>Мини-тесты</h2>
            <p className="muted small">Выбери тему — агент составит вопросы с разными типами: суть, главное, лишнее, продолжи мысль.</p>
          </div>
          <div className="row">
            <select className="select" style={{ width: 260 }} value={topicId} onChange={(e) => { setTopicId(e.target.value); setQuiz(null); setChecked(false) }}>
              <option value="">Выбери тему…</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <button className="btn btn-primary btn-sm" disabled={!topicId || busy} onClick={() => { setNonce(0); startQuiz(topicId, 0) }}>
              {busy ? <span className="spinner" /> : 'Начать'}
            </button>
          </div>
        </div>
        {error && <div className="toast err" style={{ position: 'static', marginTop: 12 }}>⚠ {error}</div>}
      </div>

      {quiz && (
        <div className="card anim-in">
          <div className="row-between mb">
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>{quiz.topicTitle}</h3>
            <div className="row">
              {source === 'demo' && <span className="chip">Офлайн-вопросы</span>}
              <span className="chip">{quiz.questions.length} вопросов</span>
            </div>
          </div>

          {quiz.questions.map((q, qi) => (
            <div key={qi} className="mb" style={{ paddingBottom: 18, borderBottom: '1px solid var(--border)' }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                <p style={{ fontWeight: 700, flex: 1, lineHeight: 1.55 }}>
                  <span className="muted" style={{ fontFamily: 'var(--font-mono)', marginRight: 8 }}>{String(qi + 1).padStart(2, '0')}</span>
                  {q.q}
                </p>
                {q.type && <span className="chip" style={{ flexShrink: 0 }}>{TYPE_LABELS[q.type] || q.type}</span>}
              </div>
              <div className="mt">
                {(q.options || []).map((opt, oi) => {
                  let cls = ''
                  if (checked) {
                    if (oi === q.answerIndex) cls = 'correct'
                    else if (answers[qi] === oi) cls = 'wrong'
                  }
                  return (
                    <button
                      key={oi}
                      className={`quiz-opt ${cls}`}
                      disabled={checked}
                      onClick={() => setAnswers({ ...answers, [qi]: oi })}
                    >
                      <span className="opt-letter">{LETTERS[oi] || oi + 1}</span>
                      <span>{opt}</span>
                    </button>
                  )
                })}
              </div>
              {checked && (
                <p className="small mt" style={{ color: answers[qi] === q.answerIndex ? 'var(--green)' : 'var(--accent)' }}>
                  {answers[qi] === q.answerIndex ? '✓ Верно. ' : '✕ Неверно. '}{q.explanation}
                </p>
              )}
            </div>
          ))}

          {!checked ? (
            <div className="row-between">
              <button className="btn btn-primary" onClick={finish} disabled={Object.keys(answers).length < quiz.questions.length}>
                Проверить ответы
              </button>
              <button className="btn btn-ghost btn-sm" onClick={regenerate} disabled={busy}>
                {busy ? <span className="spinner light" /> : '↻ Другие вопросы'}
              </button>
            </div>
          ) : (
            <div className="row-between">
              <div>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, color: correctCount === quiz.questions.length ? 'var(--green)' : 'var(--accent)' }}>
                  {correctCount}/{quiz.questions.length}
                </span>
                <span className="muted small" style={{ marginLeft: 10 }}>
                  {correctCount === quiz.questions.length ? 'Идеально! 🎉' : correctCount >= quiz.questions.length / 2 ? 'Хорошо, повтори ошибки' : 'Перечитай тему и попробуй снова'}
                </span>
              </div>
              <div className="row">
                <button className="btn btn-ghost btn-sm" onClick={regenerate} disabled={busy}>↻ Другие вопросы</button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setQuiz(null); setAnswers({}); setChecked(false) }}>Выбрать тему</button>
              </div>
            </div>
          )}
        </div>
      )}

      {!quiz && (
        <div className="card anim-in anim-in-1">
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, marginBottom: 12 }}>Готовые тесты из плана</h3>
          <div className="grid grid-3">
            {preset.map((q) => (
              <button key={q.topicId} className="card hoverable" style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={() => { setTopicId(q.topicId); setNonce(0); startQuiz(q.topicId, 0) }}>
                <div style={{ fontWeight: 800 }}>{q.topicTitle}</div>
                <div className="muted small mt">{q.questions?.length || 0} вопросов</div>
              </button>
            ))}
            {preset.length === 0 && <p className="muted small">В плане нет готовых тестов — выбери тему сверху, агент составит вопросы.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
