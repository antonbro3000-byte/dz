// Хранилище: localStorage. Планы, прогресс, отметки.
const KEY = 'dz-state-v1'

const empty = {
  plans: [],          // [{ id, subject, createdAt, deadline, minutesPerDay, plan }]
  activePlanId: null,
  doneTopics: {},     // topicId -> true
  quizResults: {},    // topicId -> { correct, total, at }
  flashProgress: {},  // index -> { ease, reps, due }
  streak: { last: null, count: 0 },
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return structuredClone(empty)
    return { ...structuredClone(empty), ...JSON.parse(raw) }
  } catch {
    return structuredClone(empty)
  }
}

export function saveState(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* переполнение — молча */ }
}

export function touchStreak(state) {
  const today = new Date().toDateString()
  if (state.streak.last === today) return state
  const yesterday = new Date(Date.now() - 86400000).toDateString()
  state.streak.count = state.streak.last === yesterday ? state.streak.count + 1 : 1
  state.streak.last = today
  return state
}

export function allTopics(plan) {
  return (plan?.days || []).flatMap((d) => (d.topics || []).map((t) => ({ ...t, day: d.day })))
}

export function planStats(plan, doneTopics) {
  const topics = allTopics(plan)
  const done = topics.filter((t) => doneTopics[t.id]).length
  const total = topics.length || 1
  return { total: topics.length, done, pct: Math.round((done / total) * 100) }
}
