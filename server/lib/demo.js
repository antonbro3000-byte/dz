// Демо-генератор: работает без LM Studio (резервный режим).
// Делит материал на темы, распределяет по дням, собирает простые тесты.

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

export function generateDemoPlan({ subject, minutesPerDay, daysAvailable, material }) {
  const tickets = splitIntoTickets(material)
  const days = Math.max(1, daysAvailable || 3)
  const topicsPerDay = Math.max(1, Math.ceil(tickets.length / days))
  const minutesPerTopic = Math.max(10, Math.round(minutesPerDay / topicsPerDay))

  const allTopics = tickets.map((t, i) => ({
    id: `t${i + 1}`,
    title: titleFromText(t, i),
    description: t.slice(0, 400),
    keyPoints: keyPointsFrom(t),
    estimatedMinutes: minutesPerTopic,
    difficulty: (i % 3) + 1,
  }))

  const planDays = []
  for (let d = 0; d < days; d++) {
    const slice = allTopics.slice(d * topicsPerDay, (d + 1) * topicsPerDay)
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

  const quizzes = allTopics.slice(0, 8).map((t) => ({
    topicId: t.id,
    topicTitle: t.title,
    questions: [
      {
        q: `Что главное в теме «${t.title}»?`,
        options: [t.keyPoints[0] || t.description.slice(0, 80), 'Ничего важного', 'Это не нужно знать', 'Всё сразу забыть'],
        answerIndex: 0,
        explanation: 'Правильный ответ — первый пункт из ключевых.',
      },
      {
        q: `Какой пункт относится к теме «${t.title}»?`,
        options: ['Случайный пункт', t.keyPoints[1] || t.keyPoints[0] || '—', 'Не относится', 'Секрет'],
        answerIndex: 1,
        explanation: 'Сверься с ключевыми пунктами темы.',
      },
    ],
  }))

  const flashcards = allTopics.slice(0, 12).map((t) => ({
    front: t.title,
    back: t.keyPoints[0] || t.description.slice(0, 120),
    topicId: t.id,
  }))

  return {
    subject: subject || 'Мой предмет',
    summary: `Демо-режим: ${allTopics.length} тем на ${planDays.length} дн. Подключи LM Studio для умного плана.`,
    totalDays: planDays.length,
    days: planDays,
    quizzes,
    flashcards,
    demo: true,
  }
}
