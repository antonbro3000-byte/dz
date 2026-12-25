// API-клиент: сервер-прокси → LM Studio. Прямой вызов LM Studio из браузера
// невозможен (CORS + localhost пользователя), поэтому идём через /api.
const API = '/api'

async function req(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`)
  return data
}

export const api = {
  health: () => req('/health'),
  lmStatus: () => req('/lmstudio/status'),
  generatePlan: (payload) => req('/ai/plan', { method: 'POST', body: JSON.stringify(payload) }),
  explain: (payload) => req('/ai/explain', { method: 'POST', body: JSON.stringify(payload) }),
  quiz: (payload) => req('/ai/quiz', { method: 'POST', body: JSON.stringify(payload) }),
  ocr: (payload) => req('/ai/ocr', { method: 'POST', body: JSON.stringify(payload) }),
  async parseFile(file) {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(`${API}/files/parse`, { method: 'POST', body: fd })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Не удалось прочитать файл')
    return data
  },
}

// Читаем картинку в dataURL для vision-модели
export function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

export function daysUntil(dateStr) {
  if (!dateStr) return null
  const now = new Date(); now.setHours(0, 0, 0, 0)
  const target = new Date(dateStr); target.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((target - now) / 86400000))
}

export function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })
}
