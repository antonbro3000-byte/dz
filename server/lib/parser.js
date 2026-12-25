// Парсинг загруженных файлов: txt/md — текст, pdf — pdf-parse, docx — mammoth
import { createRequire } from 'module'
const require = createRequire(import.meta.url)

export const ALLOWED_EXTENSIONS = ['.txt', '.md', '.pdf', '.docx']
export const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
export const MAX_TEXT_LENGTH = 50000

export function sanitizeText(text) {
  if (!text) return ''
  return String(text)
    .replace(/\0/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .slice(0, MAX_TEXT_LENGTH)
    .trim()
}

export async function parseBuffer(buffer, originalName) {
  const lower = (originalName || '').toLowerCase()
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    return sanitizeText(buffer.toString('utf-8'))
  }
  if (lower.endsWith('.pdf')) {
    const pdf = require('pdf-parse')
    const data = await pdf(buffer)
    return sanitizeText(data.text)
  }
  if (lower.endsWith('.docx')) {
    const mammoth = require('mammoth')
    const result = await mammoth.extractRawText({ buffer })
    return sanitizeText(result.value)
  }
  throw new Error('Поддерживаются только .txt, .md, .pdf, .docx')
}

export function validateFile(file) {
  if (!file) throw new Error('Файл не загружен')
  if (file.size > MAX_FILE_SIZE) throw new Error('Файл больше 10 MB')
  const lower = (file.originalname || '').toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((e) => lower.endsWith(e))) {
    throw new Error('Неподдерживаемый формат. Нужен .txt, .md, .pdf или .docx')
  }
}
