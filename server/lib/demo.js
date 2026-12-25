// Демо-генератор: работает без LM Studio (резервный режим).
// Делит материал на темы, распределяет по дням, собирает тесты и карточки.

function splitIntoTickets(material) {
  const text = String(material || '').trim()
  if (!text) return []
  // Разбиваем по строкам/абзацам, отбрасываем пустые и слишком короткие
  const chunks = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8)
  if (chunks.length === 0) return [text.slice(0, 500)]
  // Если много мелких строк — склеиваем по 2-3
  if (chunks.length > 24) {
    const grouped = []
    for (let i = 0; i < chunks.length; i += 3) {
      grouped.push(chunks.slice(i, i + 3).join(' '))
    }
    return grouped
  }
  return chunks
}

function titleFromText(text, index) {
  const clean = text.replace(/^(билет|вопрос|тема|задание)\s*\d*[:.)\-]*/i, '').trim()
  const words = clean.split(/\s+/).slice(0, 6).join(' ')
  return words.length > 4 ? words.charAt(0).toUpperCase() + words.slice(1) : `Тема ${index + 1}`
}

function keyPointsFrom(text) {
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 10)
  const points = sentences.slice(0, 4).map((s) => s.slice(0, 140))
  if (points.length === 0) points.push(text.slice(0, 140))
  return points
}

function shuffleArr(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function uniqList(arr) {
  const seen = new Set()
  const out = []
  for (const s of arr || []) {
    const v = String(s ?? '').trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out
}

const GENERIC_DISTRACTORS = [
  'Ничего из перечисленного',
  'Все перечисленное',
  'Это не относится к теме',
  'Только в другой теме',
  'Случайный вариант',
  'Невозможно определить',
]

// Собирает вопрос с 4 вариантами и перемешанными ответами.
function makeQuestion(q, correct, wrongs, explanation, type) {
  if (!correct) return null
  const wrong = uniqList(wrongs).filter((w) => w !== correct)
  const fill = uniqList([...wrongs, ...GENERIC_DISTRACTORS])
  let i = 0
  while (wrong.length < 3 && i < fill.length) {
    if (!wrong.includes(fill[i]) && fill[i] !== correct) wrong.push(fill[i])
    i++
  }
  const options = shuffleArr([correct, ...wrong.slice(0, 3)])
  return { q, options, answerIndex: options.indexOf(correct), explanation, type }
}

// Офлайн-генератор тестовых вопросов по теме.
// pool — ключевые пункты других тем (для правдоподобных «лишних» вариантов).
export function generateQuestions({ topicTitle, description, keyPoints, pool = [], count = 4 }) {
  const title = topicTitle || 'тема'
  const desc = String(description || '').trim()
  const points = uniqList((keyPoints || []).map((s) => String(s).trim().replace(/[.]+$/, '')).filter((s) => s.length > 3))
  const poolItems = uniqList(pool).filter((p) => !points.includes(p))
  const candidates = []

  const main = points[0] || (desc ? desc.slice(0, 140) : '')
  candidates.push(makeQuestion(
    `Какое утверждение лучше всего раскрывает суть темы «${title}»?`,
    main,
    [...points.slice(1), ...poolItems],
    'Это ключевой пункт темы — именно он отражает её суть.',
    'суть',
  ))

  candidates.push(makeQuestion(
    `Что является главным в теме «${title}»?`,
    points[1] || points[0],
    poolItems,
    'Главное — это ключевой пункт темы.',
    'главное',
  ))

  if (poolItems.length) {
    candidates.push(makeQuestion(
      `Какой пункт НЕ относится к теме «${title}»?`,
      poolItems[0],
      points.slice(0, 3),
      'Этот пункт относится к другой теме — важно уметь их различать.',
      'лишнее',
    ))
  }

  if (points.length >= 2) {
    candidates.push(makeQuestion(
      `Продолжи мысль: «${points[0]}» — это…`,
      points[1],
      [...points.slice(2), ...poolItems],
      'Именно так раскрывается ключевой пункт темы.',
      'продолжение',
    ))
  }

  if (desc) {
    candidates.push(makeQuestion(
      `О чём идёт речь в описании: «${desc.slice(0, 90)}${desc.length > 90 ? '…' : ''}»?`,
      title,
      poolItems,
      'Описание темы прямо указывает на её название.',
      'определение',
    ))
  }

  const seen = new Set()
  const out = []
  for (const q of shuffleArr(candidates)) {
    if (!q || seen.has(q.q)) continue
    seen.add(q.q)
    out.push(q)
    if (out.length >= count) break
  }
  return out
}

export function generateDemoPlan({ subject, minutesPerDay, daysAvailable, material }) {
  const tickets = splitIntoTickets(material)
  const days = Math.max(1, daysAvailable || 3)
  const topicsPerDay = Math.max(1, Math.ceil(tickets.length / days))
  const minutesPerTopic = Math.max(10, Math.round(minutesPerDay / topicsPerDay))

  const topicList = tickets.map((t, i) => ({
    id: `t${i + 1}`,
    title: titleFromText(t, i),
    description: t.slice(0, 400),
    keyPoints: keyPointsFrom(t),
    estimatedMinutes: minutesPerTopic,
    difficulty: (i % 3) + 1,
  }))

  const planDays = []
  for (let d = 0; d < days; d++) {
    const slice = topicList.slice(d * topicsPerDay, (d + 1) * topicsPerDay)
    if (slice.length === 0 && d > 0) break
    planDays.push({
      day: d + 1,
      title: d === days - 1 ? 'Повторение и пробный тест' : `День ${d + 1}: ${slice[0]?.title || 'Изучение'}`,
      minutes: minutesPerDay,
      topics: slice,
      tasks: [
        `Прочитай и разбери: ${slice.map((t) => t.title).join(', ') || 'материал дня'}`,
        'Выпиши главные определения своими словами',
        'Пройди мини-тест по темам дня',
      ],
    })
  }
  // Последний день — повторение
  if (planDays.length > 1) {
    const last = planDays[planDays.length - 1]
    last.title = 'Повторение и пробный тест'
    last.tasks = ['Повтори все темы', 'Пройди общий тест', 'Разбери ошибки']
  }

  const allPoints = topicList.flatMap((t) => t.keyPoints)
  const quizzes = topicList.slice(0, 10).map((t) => {
    const pool = allPoints.filter((p) => !t.keyPoints.includes(p))
    return {
      topicId: t.id,
      topicTitle: t.title,
      questions: generateQuestions({
        topicTitle: t.title,
        description: t.description,
        keyPoints: t.keyPoints,
        pool,
        count: 4,
      }),
    }
  }).filter((q) => q.questions.length > 0)

  const flashcards = topicList.slice(0, 12).map((t) => ({
    front: t.title,
    back: t.keyPoints[0] || t.description.slice(0, 120),
    topicId: t.id,
  }))

  return {
    subject: subject || 'Мой предмет',
    summary: `Демо-режим: ${topicList.length} тем на ${planDays.length} дн. Подключи LM Studio для умного плана.`,
    totalDays: planDays.length,
    days: planDays,
    quizzes,
    flashcards,
    demo: true,
  }
}
