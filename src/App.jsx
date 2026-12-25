import { useEffect, useMemo, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import Dashboard from './components/Dashboard.jsx'
import CreatePlan from './components/CreatePlan.jsx'
import PlanView from './components/PlanView.jsx'
import LearnView from './components/LearnView.jsx'
import QuizView from './components/QuizView.jsx'
import FlashcardsView from './components/FlashcardsView.jsx'
import ProgressView from './components/ProgressView.jsx'
import { api } from './lib/api.js'
import { loadState, saveState, touchStreak } from './lib/storage.js'

const TITLES = {
  dashboard: ['Главная', 'Твой прогресс и следующие шаги'],
  create: ['Новый план', 'Загрузи материал — агент разложит его по дням'],
  plan: ['План по дням', 'Нагрузка распределена под твой лимит минут'],
  learn: ['Учеба', 'Изучай темы и проси ИИ объяснить проще'],
  quiz: ['Мини-тесты', 'Проверяй знания сразу после темы'],
  flashcards: ['Карточки', 'Интервальные повторения для прочной памяти'],
  progress: ['Прогресс', 'Статистика, планы и результаты тестов'],
}

export default function App() {
  const [state, setState] = useState(loadState)
  const [view, setView] = useState('dashboard')
  const [lmStatus, setLmStatus] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [selectedTopic, setSelectedTopic] = useState(null)
  const [quizDay, setQuizDay] = useState(null)

  useEffect(() => { saveState(state) }, [state])

  useEffect(() => {
    api.lmStatus().then(setLmStatus).catch(() => setLmStatus({ connected: false, models: [] }))
    const t = setInterval(() => api.lmStatus().then(setLmStatus).catch(() => {}), 30000)
    return () => clearInterval(t)
  }, [])

  const activePlan = useMemo(
    () => state.plans.find((p) => p.id === state.activePlanId) || state.plans[0] || null,
    [state.plans, state.activePlanId]
  )

  function showToast(msg, kind = 'ok') {
    setToast({ msg, kind })
    setTimeout(() => setToast(null), 4200)
  }

  function handleCreated(plan, meta) {
    const entry = {
      id: 'p' + Date.now(),
      subject: meta.subject,
      deadline: meta.deadline,
      minutesPerDay: meta.minutesPerDay,
      createdAt: new Date().toISOString(),
      plan: { ...plan, source: meta.source },
    }
    setState((s) => touchStreak({ ...s, plans: [entry, ...s.plans], activePlanId: entry.id }))
    setView('plan')
    showToast(plan.demo || meta.source === 'demo' ? 'План готов (демо-режим). Подключи LM Studio для ИИ-плана.' : 'План готов! Агент распределил темы по дням.')
  }

  function toggleTopic(id) {
    setState((s) => touchStreak({ ...s, doneTopics: { ...s.doneTopics, [id]: !s.doneTopics[id] } }))
  }

  function saveQuizResult(topicId, correct, total) {
    setState((s) => touchStreak({ ...s, quizResults: { ...s.quizResults, [topicId]: { correct, total, at: Date.now() } } }))
    showToast(`Тест: ${correct}/${total}`)
  }

  function setFlash(idx, val) {
    setState((s) => ({ ...s, flashProgress: { ...s.flashProgress, [idx]: val } }))
  }

  function deletePlan(id) {
    setState((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== id), activePlanId: s.activePlanId === id ? null : s.activePlanId }))
    showToast('План удалён')
  }

  const [title, subtitle] = TITLES[view] || TITLES.dashboard

  return (
    <div className="app">
      <Sidebar
        view={view} setView={setView}
        open={sidebarOpen} onClose={() => setSidebarOpen(false)}
        lmStatus={lmStatus} planCount={state.plans.length}
      />
      {sidebarOpen && (
        <div className="modal-overlay" style={{ zIndex: 15 }} onClick={() => setSidebarOpen(false)} />
      )}

      <main className="main">
        <div className="topbar">
          <div className="row">
            <button className="hamburger" onClick={() => setSidebarOpen(true)}>☰</button>
            <div>
              <h1>{title}</h1>
              <div className="subtitle">{subtitle}</div>
            </div>
          </div>
          <span className={`chip ${lmStatus?.connected ? 'green' : ''}`}>
            <span className={`dot ${lmStatus?.connected ? 'on' : 'demo'}`} style={{ width: 7, height: 7 }} />
            {lmStatus?.connected ? 'LM Studio онлайн' : 'Демо-режим'}
          </span>
        </div>

        {view === 'dashboard' && <Dashboard state={state} setView={setView} activePlan={activePlan} lmStatus={lmStatus} />}
        {view === 'create' && <CreatePlan onCreated={handleCreated} lmStatus={lmStatus} />}
        {view === 'plan' && (
          <PlanView
            activePlan={activePlan} doneTopics={state.doneTopics} toggleTopic={toggleTopic}
            onLearn={(t) => { setSelectedTopic(t); setView('learn') }}
            onQuiz={(day) => { setQuizDay(day); setView('quiz') }}
          />
        )}
        {view === 'learn' && (
          <LearnView
            activePlan={activePlan} doneTopics={state.doneTopics} toggleTopic={toggleTopic}
            selectedTopic={selectedTopic} setSelectedTopic={setSelectedTopic}
          />
        )}
        {view === 'quiz' && <QuizView activePlan={activePlan} saveQuizResult={saveQuizResult} quizDay={quizDay} setQuizDay={setQuizDay} />}
        {view === 'flashcards' && <FlashcardsView activePlan={activePlan} flashProgress={state.flashProgress} setFlash={setFlash} />}
        {view === 'progress' && (
          <ProgressView
            state={state} activePlan={activePlan} plans={state.plans}
            setActivePlanId={(id) => setState((s) => ({ ...s, activePlanId: id }))}
            deletePlan={deletePlan}
          />
        )}
      </main>

      {toast && <div className={`toast ${toast.kind === 'err' ? 'err' : 'ok'}`}>{toast.msg}</div>}
    </div>
  )
}
