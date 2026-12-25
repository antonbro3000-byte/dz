import { useState } from 'react'
import { api } from '../lib/api.js'
import { allTopics } from '../lib/storage.js'

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е']

export default function QuizView({ activePlan, saveQuizResult, quizDay, setQuizDay }) {
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [topicId, setTopicId] = useState('')

  const topics = activePlan ? allTopics(activePlan.plan) : []
  const preset = activePlan?.plan?.quizzes || []

  async function startQuiz(tid) {
    const t = topics.find((x) => x.id === tid)
    if (!t) return
    setBusy(true); setError('')
    // Сначала пробуем готовый тест из плана
    const fromPlan = preset.find((q) => q.topicId === tid)
    if (fromPlan?.questions?.length) {
      setQuiz(fromPlan); setAnswers({}); setChecked(false); setBusy(false); return
    }
    try {
      const data = await api.quiz({ topicTitle: t.title, description: t.description, count: 5 })
      setQuiz(data.quiz); setAnswers({}); setChecked(false)
    } catch (e) { setError(e.message) }
    setBusy(false)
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
            <p className="muted small">Проверь себя по теме — сразу видно ошибки и объяснения.</p>
          </div>
          <div className="row">
            <select className="select" style={{ width: 260 }} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">Выбери тему…</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <button className="btn btn-primary btn-sm" disabled={!topicId || busy} onClick={() => startQuiz(topicId)}>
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
            <span className="chip">{quiz.questions.length} вопросов</span>
          </div>

          {quiz.questions.map((q, qi) => (
            <div key={qi} className="mb" style={{ paddingBottom: 18, borderBottom: '1px solid var(--border)' }}>
              <p style={{ fontWeight: 700, marginBottom: 12 }}>{qi + 1}. {q.q}</p>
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
              {checked && answers[qi] !== q.answerIndex && (
                <p className="small mt" style={{ color: 'var(--green)' }}>✓ {q.explanation}</p>
              )}
              {checked && answers[qi] === q.answerIndex && q.explanation && (
                <p className="small muted mt">{q.explanation}</p>
              )}
            </div>
          ))}

          {!checked ? (
            <button className="btn btn-primary" onClick={finish} disabled={Object.keys(answers).length < quiz.questions.length}>
              Проверить ответы
            </button>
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
              <button className="btn btn-ghost btn-sm" onClick={() => { setQuiz(null); setAnswers({}); setChecked(false) }}>Выбрать другую тему</button>
            </div>
          )}
        </div>
      )}

      {!quiz && (
        <div className="card anim-in anim-in-1">
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15, marginBottom: 12 }}>Готовые тесты из плана</h3>
          <div className="grid grid-3">
            {preset.map((q) => (
              <button key={q.topicId} className="card hoverable" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => { setTopicId(q.topicId); startQuiz(q.topicId) }}>
                <div style={{ fontWeight: 800 }}>{q.topicTitle}</div>
                <div className="muted small mt">{q.questions?.length || 0} вопросов</div>
              </button>
            ))}
            {preset.length === 0 && <p className="muted small">В плане нет готовых тестов — выбери тему сверху, агент составит тест.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
