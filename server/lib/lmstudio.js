// Клиент LM Studio (OpenAI-совместимый API: http://127.0.0.1:1234/v1)
const LM_STUDIO_URL = process.env.LM_STUDIO_URL || 'http://127.0.0.1:1234'
const DEFAULT_MODEL = process.env.LM_STUDIO_MODEL || 'local-model'

export function getLmStudioUrl() {
  return LM_STUDIO_URL
}

export async function fetchModels() {
  const res = await fetch(`${LM_STUDIO_URL}/v1/models`, {
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`LM Studio вернул ${res.status}`)
  const data = await res.json()
  const models = (data.data || []).map((m) => m.id)
  return { ok: true, models, url: LM_STUDIO_URL }
}

export async function checkStatus() {
  try {
    const { models } = await fetchModels()
    return { connected: true, models, url: LM_STUDIO_URL, model: models[0] || DEFAULT_MODEL }
  } catch (e) {
    return { connected: false, models: [], url: LM_STUDIO_URL, error: e.message || 'LM Studio недоступен' }
  }
}

function extractJson(text) {
  if (!text) return null
  // Убираем markdown-обёртки ```json ... ```
  let t = text.trim()
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  // Ищем первый { ... последний }
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end === -1) return null
  try {
    return JSON.parse(t.slice(start, end + 1))
  } catch {
    return null
  }
}

export async function chatJson({ system, user, model, temperature = 0.6, images }) {
  const content = images?.length
    ? [
        { type: 'text', text: user },
        ...images.map((img) => ({ type: 'image_url', image_url: { url: img } })),
      ]
    : user

  const res = await fetch(`${LM_STUDIO_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(180000),
    body: JSON.stringify({
      model: model || DEFAULT_MODEL,
      temperature,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
    }),
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`LM Studio: ${res.status} ${body.slice(0, 300)}`)
  }

  const data = await res.json()
  const raw = data.choices?.[0]?.message?.content || ''
  const parsed = extractJson(raw)
  if (!parsed) throw new Error('Модель не вернула валидный JSON. Попробуй ещё раз или смени модель.')
  return { data: parsed, raw, model: data.model || model || DEFAULT_MODEL }
}
