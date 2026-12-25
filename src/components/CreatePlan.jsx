import { useState, useRef } from 'react'
import { api, fileToDataURL, daysUntil } from '../lib/api.js'

const EXAMPLE = `Билет 1. Что такое фотосинтез? Процесс образования органических веществ из углекислого газа и воды под действием света.
Билет 2. Строение клетки. Клетка — основная единица жизни. Ядро, цитоплазма, мембрана.
Билет 3. Дыхание растений. Газообмен, устьица, роль кислорода.
Билет 4. Питание растений. Корневое и воздушное питание, минеральные вещества.
Билет 5. Размножение растений. Цветок, опыление, образование семян и плодов.`

export default function CreatePlan({ onCreated, lmStatus }) {
  const [tab, setTab] = useState('text')
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [parsing, setParsing] = useState(false)
  const [imageData, setImageData] = useState('')
  const [imageName, setImageName] = useState('')
  const [ocrText, setOcrText] = useState('')
  const [ocrBusy, setOcrBusy] = useState(false)

  const [subject, setSubject] = useState('')
  const [level, setLevel] = useState('школа')
  const [goal, setLevelGoal] = useState('сдать на отлично')
  const [deadline, setDeadline] = useState('')
  const [minutes, setMinutes] = useState(60)
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const fileRef = useRef(null)
  const imgRef = useRef(null)

  const days = daysUntil(deadline)
  const effectiveModel = model || lmStatus?.model || ''

  async function handleFile(file) {
    if (!file) return
    setError(''); setParsing(true)
    try {
      const data = await api.parseFile(file)
      setText(data.text); setFileName(data.filename)
    } catch (e) { setError(e.message) }
    setParsing(false)
  }

  async function handleImage(file) {
    if (!file) return
    setError('')
    const url = await fileToDataURL(file)
    setImageData(url); setImageName(file.name); setOcrText('')
  }

  async function runOcr() {
    if (!imageData) return
    setOcrBusy(true); setError('')
    try {
      const data = await api.ocr({ image: imageData, model: effectiveModel || undefined })
      setOcrText(data.text || '')
      if (!data.text) setError('Текст не распознан. Попробуй более чёткое фото.')
    } catch (e) { setError(e.message) }
    setOcrBusy(false)
  }

  async function generate() {
    setError('')
    const material = tab === 'photo' ? (ocrText || text) : text
    if (!material.trim() && tab !== 'photo') { setError('Вставь текст билетов или загрузи файл'); return }
    if (tab === 'photo' && !imageData) { setError('Загрузи фото конспекта'); return }
    setBusy(true)
    try {
      const payload = {
        subject: subject || 'Мой предмет',
        level, goal,
        minutesPerDay: minutes,
        daysAvailable: days && days > 0 ? days : 3,
        material: material || 'Билеты на фото',
        model: effectiveModel || undefined,
        images: tab === 'photo' && imageData ? [imageData] : undefined,
      }
      const data = await api.generatePlan(payload)
      onCreated(data.plan, { subject: payload.subject, deadline, minutesPerDay: minutes, source: data.source })
    } catch (e) { setError(e.message) }
    setBusy(false)
  }

  return (
    <div className="grid" style={{ gridTemplateColumns: '1.4fr 1fr', alignItems: 'start' }} id="create-grid">
      <div className="card anim-in">
        <div className="tabs">
          <button className={`tab ${tab === 'text' ? 'active' : ''}`} onClick={() => setTab('text')}>📝 Текст</button>
          <button className={`tab ${tab === 'file' ? 'active' : ''}`} onClick={() => setTab('file')}>📎 Файл</button>
          <button className={`tab ${tab === 'photo' ? 'active' : ''}`} onClick={() => setTab('photo')}>📷 Фото</button>
        </div>

        {tab === 'text' && (
          <>
            <div className="field">
              <label>Билеты / конспект (вставь текстом)</label>
              <textarea className="textarea" placeholder="Билет 1. ...&#10;Билет 2. ..." value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setText(EXAMPLE)}>Вставить пример</button>
            <span className="muted small" style={{ marginLeft: 10 }}>{text.length} символов</span>
          </>
        )}

        {tab === 'file' && (
          <>
            <div
              className={`dropzone ${drag ? 'drag' : ''}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); handleFile(e.dataTransfer.files[0]) }}
            >
              <div className="big">{parsing ? '⏳' : '📎'}</div>
              <strong>{parsing ? 'Читаем файл…' : 'Перетащи файл сюда или нажми'}</strong>
              <p>.txt, .md, .pdf, .docx — до 10 MB</p>
              {fileName && <p style={{ color: 'var(--green)', marginTop: 8 }}>✓ {fileName}</p>}
            </div>
            <input ref={fileRef} type="file" accept=".txt,.md,.pdf,.docx" hidden onChange={(e) => handleFile(e.target.files[0])} />
            {text && (
              <div className="field mt">
                <label>Извлечённый текст ({text.length} симв.)</label>
                <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} />
              </div>
            )}
          </>
        )}

        {tab === 'photo' && (
          <>
            <div
              className={`dropzone ${drag ? 'drag' : ''}`}
              onClick={() => imgRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); handleImage(e.dataTransfer.files[0]) }}
            >
              <div className="big">📷</div>
              <strong>Фото билетов или конспекта</strong>
              <p>Нужна vision-модель в LM Studio для распознавания</p>
              {imageName && <p style={{ color: 'var(--green)', marginTop: 8 }}>✓ {imageName}</p>}
            </div>
            <input ref={imgRef} type="file" accept="image/*" hidden onChange={(e) => handleImage(e.target.files[0])} />
            {imageData && (
              <div className="mt">
                <img src={imageData} alt="Загруженное фото" style={{ width: '100%', borderRadius: 14, border: '1px solid var(--border)' }} />
                <div className="row mt" style={{ flexWrap: 'wrap' }}>
                  <button className="btn btn-ghost btn-sm" onClick={runOcr} disabled={ocrBusy}>
                    {ocrBusy ? <><span className="spinner light" /> Распознаём…</> : '🔍 Распознать текст (OCR)'}
                  </button>
                  <span className="muted small">или сразу генерируй план — фото уйдёт модели</span>
                </div>
                {ocrText && (
                  <div className="field mt">
                    <label>Распознанный текст</label>
                    <textarea className="textarea" value={ocrText} onChange={(e) => setOcrText(e.target.value)} />
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {error && <div className="toast err" style={{ position: 'static', marginTop: 16 }}>⚠ {error}</div>}
      </div>

      <div className="card anim-in anim-in-1">
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 16, marginBottom: 18 }}>Параметры подготовки</h3>

        <div className="field">
          <label>Предмет</label>
          <input className="input" placeholder="Например: Биология, История…" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>

        <div className="grid grid-2" style={{ gap: 12 }}>
          <div className="field">
            <label>Уровень</label>
            <select className="select" value={level} onChange={(e) => setLevel(e.target.value)}>
              <option>школа</option><option>колледж</option><option>вуз</option><option>курсы</option>
            </select>
          </div>
          <div className="field">
            <label>Цель</label>
            <select className="select" value={goal} onChange={(e) => setLevelGoal(e.target.value)}>
              <option>сдать</option><option>сдать на отлично</option><option>понять глубоко</option><option>повторить быстро</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label>Дата экзамена / дедлайн</label>
          <input type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          {days !== null && <p className="muted small" style={{ marginTop: 6 }}>Осталось дней: <strong style={{ color: 'var(--accent)' }}>{days}</strong></p>}
        </div>

        <div className="field">
          <label>Минут в день</label>
          <div className="range-row">
            <input type="range" min={15} max={240} step={15} value={minutes} onChange={(e) => setMinutes(+e.target.value)} />
            <span className="range-val">{minutes} мин</span>
          </div>
        </div>

        <div className="field">
          <label>Модель LM Studio (необязательно)</label>
          <select className="select" value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">Авто (первая доступная)</option>
            {(lmStatus?.models || []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <p className="muted small" style={{ marginTop: 6 }}>
            {lmStatus?.connected ? `● Подключено: ${lmStatus.url}` : '○ LM Studio не найден — сработает демо-режим'}
          </p>
        </div>

        <button className="btn btn-primary" style={{ width: '100%', padding: 16 }} onClick={generate} disabled={busy}>
          {busy ? <><span className="spinner" /> Агент составляет план…</> : '✦ Сгенерировать план'}
        </button>
        <p className="muted small" style={{ textAlign: 'center', marginTop: 10 }}>
          {lmStatus?.connected ? 'План сделает локальная модель' : 'Без LM Studio — умный демо-план'}
        </p>
      </div>
    </div>
  )
}
