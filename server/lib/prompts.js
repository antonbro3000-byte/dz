// Промпты для LM Studio — строгий JSON, русский язык, педагогическая структура

export const SYSTEM_PROMPT = `Ты — опытный репетитор и методист. Твоя задача — превратить учебный материал (билеты, конспект, текст) в структурированный план подготовки.
Правила:
- Отвечай ТОЛЬКО валидным JSON, без markdown, без пояснений вне JSON.
- Все тексты на русском языке.
- Распределяй темы равномерно по дням, учитывая лимит минут в день.
- Сначала лёгкие темы, потом сложные. Последние 1-2 дня — повторение и пробный тест.
- Для каждой темы дай 3-5 ключевых пунктов и оценку сложности 1-5.
- Мини-тесты: 2-4 вопроса на тему, 4 варианта ответа, правильный — answerIndex.
- Карточки: короткие вопрос/ответ, 1-2 на тему.
- Не выдумывай темы вне материала, но можешь уточнять формулировки.`

export function buildPlanPrompt({ subject, level, goal, minutesPerDay, daysAvailable, material }) {
  const safeMaterial = String(material || '').slice(0, 30000)
  return `Предмет: ${subject || 'Учебный материал'}
Уровень: ${level}
Цель: ${goal}
Доступно дней: ${daysAvailable}
Минут в день: ${minutesPerDay}

Материал для изучения:
"""
${safeMaterial}
"""

Верни JSON строго по схеме:
{
  "subject": "название предмета",
  "summary": "краткое описание: сколько тем, что самое сложное",
  "totalDays": ${daysAvailable},
  "days": [
    {
      "day": 1,
      "title": "название дня, например: Основы и определения",
      "minutes": ${minutesPerDay},
      "topics": [
        {
          "id": "t1",
          "title": "название темы",
          "description": "2-3 предложения: что изучить",
          "keyPoints": ["пункт 1", "пункт 2", "пункт 3"],
          "estimatedMinutes": 30,
          "difficulty": 2
        }
      ],
      "tasks": ["конкретное действие 1", "действие 2"]
    }
  ],
  "quizzes": [
    {
      "topicId": "t1",
      "topicTitle": "название темы",
      "questions": [
        { "q": "вопрос", "options": ["А", "Б", "В", "Г"], "answerIndex": 0, "explanation": "почему так" }
      ]
    }
  ],
  "flashcards": [
    { "front": "вопрос или термин", "back": "короткий ответ", "topicId": "t1" }
  ]
}

Требования: дней ровно ${daysAvailable}, темы покрывают ВЕСЬ материал, сумма estimatedMinutes в дне ≈ ${minutesPerDay}.`
}

export function buildExplainPrompt({ topicTitle, description, keyPoints }) {
  return `Объясни тему «${topicTitle}» ученику простым языком.
Описание: ${description || ''}
Ключевые пункты: ${(keyPoints || []).join('; ')}

Верни JSON:
{
  "short": "объяснение в 3-4 предложениях, простыми словами",
  "detailed": "подробное объяснение 2-3 абзаца с примерами из жизни",
  "examples": ["пример 1", "пример 2"],
  "mnemonic": "запоминалка, ассоциация или мнемоника",
  "commonMistakes": ["типичная ошибка 1", "ошибка 2"]
}
Только JSON, на русском.`
}

export function buildQuizPrompt({ topicTitle, description, count = 5 }) {
  return `Составь мини-тест из ${count} вопросов по теме «${topicTitle}».
Описание темы: ${description || ''}

Верни JSON:
{
  "topicTitle": "${topicTitle}",
  "questions": [
    { "q": "вопрос", "options": ["А", "Б", "В", "Г"], "answerIndex": 0, "explanation": "объяснение" }
  ]
}
Только JSON, на русском. Вопросы должны проверять именно эту тему, без воды.`
}

export function buildOcrPrompt() {
  return `Ты распознаёшь текст с фотографии учебного материала (билеты, конспект, учебник).
Верни JSON: { "text": "весь распознанный текст, сохранённая структура: заголовки, нумерация билетов, абзацы" }
Если текст нечитаем — верни { "text": "" }. Только JSON.`
}
