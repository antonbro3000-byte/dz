// DZ — сервер: прокси к LM Studio + парсинг файлов + защита
// Запуск: npm run server  (порт 3001)
import express from 'express'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'

import { checkStatus, chatJson } from './lib/lmstudio.js'
import { SYSTEM_PROMPT, buildPlanPrompt, buildExplainPrompt, buildQuizPrompt, buildOcrPrompt } from './lib/prompts.js'
import { parseBuffer, validateFile, sanitizeText, MAX_FILE_SIZE } from './lib/parser.js'
import { generateDemoPlan, generateQuestions } from './lib/demo.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3001

const app = express()

// --- Защита: заголовки ---
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  next()
})

app.use(cors({ origin: true, credentials: false }))
app.use(express.json({ limit: '12mb' }))

const limiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false })
app.use('/api', limiter)

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_SIZE } })

// --- Health / статус LM Studio ---
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'dz-server', time: new Date().toISOString() }))
app.get('/api/lmstudio/status', async (req, res) => res.json(await checkStatus()))

// --- Генерация плана ---
app.post('/api/ai/plan', async (req, res) => {
  try {
    const { subject, level, goal, minutesPerDay, daysAvailable, material, model, images } = req.body || {}
    const cleanMaterial = sanitizeText(material)
    if (!cleanMaterial && !images?.length) {
      return res.status(400).json({ error: 'Нет материала: вставь текст, загрузи файл или фото' })
    }
    const days = Math.min(30, Math.max(1, parseInt(daysAvailable) || 3))
    const minutes = Math.min(480, Math.max(10, parseInt(minutesPerDay) || 60))

    try {
      const { data, model: usedModel } = await chatJson({
        system: SYSTEM_PROMPT,
        user: buildPlanPrompt({
          subject: sanitizeText(subject) || 'Учебный материал',
          level: level || 'школа',
          goal: goal || 'сдать',
          minutesPerDay: minutes,
          daysAvailable: days,
          material: cleanMaterial || 'Материал на фото — распознай и используй его.',
        }),
        model,
        images: images?.length ? images.slice(0, 3) : undefined,
      })
      return res.json({ plan: data, source: 'lmstudio', model: usedModel })
    } catch (aiError) {
      // Резерв: демо-план без LM Studio
      const plan = generateDemoPlan({
        subject: sanitizeText(subject),
        minutesPerDay: minutes,
        daysAvailable: days,
        material: cleanMaterial || 'Материал с фото: билеты к экзамену. Изучи каждую тему по порядку.',
      })
      return res.json({ plan, source: 'demo', warning: aiError.message })
    }
  } catch (e) {
    console.error('[plan]', e)
    res.status(500).json({ error: e.message || 'Ошибка генерации плана' })
  }
})

// --- Объяснение темы ---
app.post('/api/ai/explain', async (req, res) => {
  try {
    const { topicTitle, description, keyPoints, model } = req.body || {}
    if (!topicTitle) return res.status(400).json({ error: 'Нет темы' })
    try {
      const { data } = await chatJson({
        system: 'Ты — репетитор. Отвечай только JSON на русском.',
        user: buildExplainPrompt({ topicTitle, description, keyPoints }),
        model,
      })
      res.json({ explanation: data, source: 'lmstudio' })
    } catch (e) {
      res.json({
        explanation: {
          short: description || 'Изучи ключевые пункты темы и перескажи своими словами.',
          detailed: (keyPoints || []).join('. ') || 'Разбери тему по пунктам.',
          examples: ['Придумай свой пример из жизни'],
          mnemonic: 'Свяжи тему с яркой ассоциацией.',
          commonMistakes: ['Путать определения', 'Учить без примеров'],
        },
        source: 'demo',
        warning: e.message,
      })
    }
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// --- Мини-тест по теме ---
app.post('/api/ai/quiz', async (req, res) => {
  try {
    const { topicTitle, description, keyPoints, pool, count, model } = req.body || {}
    if (!topicTitle) return res.status(400).json({ error: 'Нет темы' })
    const n = Math.min(10, Math.max(1, parseInt(count) || 5))
    try {
      const { data } = await chatJson({
        system: 'Ты — составитель тестов. Отвечай только JSON на русском.',
        user: buildQuizPrompt({ topicTitle, description, keyPoints, count: n }),
        model,
      })
      res.json({ quiz: data, source: 'lmstudio' })
    } catch (e) {
      // Резерв: офлайн-генератор вопросов по ключевым пунктам темы
      const questions = generateQuestions({ topicTitle, description, keyPoints, pool, count: n })
      res.json({
        quiz: { topicTitle, questions },
        source: 'demo',
        warning: e.message,
      })
    }
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

// --- Распознавание текста с фото (vision-модель LM Studio) ---
app.post('/api/ai/ocr', async (req, res) => {
  try {
    const { image, model } = req.body || {}
    if (!image || !String(image).startsWith('data:image')) {
      return res.status(400).json({ error: 'Нужна картинка (data:image/...)' })
    }
    const { data } = await chatJson({
      system: 'Ты распознаёшь учебный текст с фото. Отвечай только JSON.',
      user: buildOcrPrompt(),
      model,
      images: [image],
    })
    res.json({ text: data.text || '', source: 'lmstudio' })
  } catch (e) {
    res.status(502).json({ error: `Не удалось распознать фото: ${e.message}. Убедись, что в LM Studio загружена vision-модель.` })
  }
})

// --- Загрузка и парсинг файла ---
app.post('/api/files/parse', upload.single('file'), async (req, res) => {
  try {
    validateFile(req.file)
    const text = await parseBuffer(req.file.buffer, req.file.originalname)
    if (!text) return res.status(400).json({ error: 'Не удалось извлечь текст из файла' })
    res.json({ text, filename: req.file.originalname, chars: text.length })
  } catch (e) {
    res.status(400).json({ error: e.message })
  }
})

// --- Продакшн: отдаём собранный фронтенд ---
const distPath = path.join(__dirname, '..', 'dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath))
  app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')))
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`DZ server → http://0.0.0.0:${PORT}`)
  console.log(`LM Studio → ${process.env.LM_STUDIO_URL || 'http://127.0.0.1:1234'}`)
})
