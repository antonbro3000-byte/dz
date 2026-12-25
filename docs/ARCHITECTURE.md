# Архитектура: LM Studio PC Agent

## 1. Цель и концепция

**LM Studio PC Agent** — локальное десктопное приложение для Windows (и кроссплатформенной разработки на Linux/macOS), которое подключается к локальному серверу **LM Studio** (OpenAI-compatible API, по умолчанию `http://127.0.0.1:1234/v1`) и позволяет нейросети выполнять действия на ПК через безопасный слой инструментов (tool calling).

Ключевой принцип проектирования: **Safety-first & Local-first**.
- Никаких облачных сервисов и телеметрии — запросы идут напрямую на локальный LM Studio.
- Никаких неконтролируемых действий — модель не выполняет команды «вслепую», а работает через строго типизированные инструменты с уровнем риска и механизмом подтверждения человеком (Human-in-the-Loop).

## 2. Общая схема

```text
┌──────────────────────────────────────────────────────────┐
│   UI: WebView2 (Windows Desktop) / Браузер (Dev/Linux)   │
│   index.html + styles.css + app.js (SSE live updates)    │
└───────────────────────────┬──────────────────────────────┘
                            │ HTTP REST + SSE (/api/*)
┌───────────────────────────▼──────────────────────────────┐
│              FastAPI Server (server.py)                  │
│   /api/status · /api/models · /api/chat · /api/stop      │
│   /api/approvals/{id} · /api/settings · /api/audit       │
└───────────────────────────┬──────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────┐
│                Agent Core (agent.py)                     │
│  Цикл tool calling: prompt -> LLM -> tool_calls ->       │
│  [Risk Check / Denylist / Approval Gate] -> execute ->   │
│  append result -> next step (<= max_steps)               │
└──────┬────────────────────┬───────────────────────┬──────┘
       │                    │                       │
┌──────▼──────┐     ┌───────▼────────┐     ┌────────▼────────┐
│ LM Studio   │     │ Security &     │     │ Tool Registry   │
│ Client      │     │ Audit Layer    │     │ (tools/*)       │
│ lmstudio.py │     │ security.py    │     │ filesystem.py   │
│             │     │                │     │ system.py       │
│ /v1/models  │     │ Risk levels    │     │ desktop.py      │
│ /v1/chat/   │     │ Path guard     │     │                 │
│ completions │     │ Command deny   │     │ Graceful OS     │
│             │     │ JSONL Audit    │     │ adapters        │
└─────────────┘     └────────────────┘     └─────────────────┘
```

## 3. Модульная структура

| Модуль | Ответственность |
|---|---|
| `src/pc_agent/config.py` | Конфигурация (Pydantic), режимы безопасности, сохранение в `%APPDATA%\LMStudioAgent\config.json` (`~/.config/lmstudio-agent/config.json` на POSIX). |
| `src/pc_agent/security.py` | Уровни риска (`LOW`, `MEDIUM`, `HIGH`), проверка путей (workspace guard), denylist катастрофических команд, журнал аудита `audit.jsonl`. |
| `src/pc_agent/lmstudio.py` | Клиент к LM Studio на базе `openai.AsyncOpenAI`: проверка соединения, автополучение списка моделей, chat completions с native tool calling. |
| `src/pc_agent/tools/base.py` | Контракты `ToolSpec`, `ToolContext`, `ToolResult`, `RiskLevel`. |
| `src/pc_agent/tools/filesystem.py` | Чтение, поиск, список каталогов, создание папок, запись и удаление файлов. |
| `src/pc_agent/tools/system.py` | Информация о системе, процессы, завершение процесса, выполнение команд (PowerShell / sh), открытие приложений и URL. |
| `src/pc_agent/tools/desktop.py` | Буфер обмена, скриншоты, клики мыши, ввод текста и горячие клавиши (через опциональные `pyperclip`, `Pillow`, `pyautogui`). |
| `src/pc_agent/agent.py` | State machine многошагового агента, очередь подтверждений (`asyncio.Future`), экстренная остановка (`Abort`), публикация событий. |
| `src/pc_agent/server.py` | FastAPI API, SSE-поток событий, раздача статического UI, корректная очистка ресурсов. |
| `src/pc_agent/app.py` | Точка входа: CLI-флаги (`--host`, `--port`, `--browser`, `--desktop`), запуск `pywebview` (WebView2 на Windows) с fallback на браузер. |

## 4. Модель безопасности

### Режимы работы
1. **`dry-run`** — агент планирует вызовы и показывает их в UI, но **не выполняет** ни одного действия.
2. **`confirm`** *(по умолчанию)* — автоматически выполняются только `LOW` (read-only) инструменты. `MEDIUM` и `HIGH` приостанавливают цикл и ждут подтверждения пользователя.
3. **`auto-safe`** — автоматически выполняются `LOW` и `MEDIUM`. Все `HIGH`-инструменты по-прежнему требуют явного одобрения.

### Уровни риска
- **`LOW`**: `list_directory`, `read_file`, `search_files`, `get_system_info`, `list_processes`, `get_clipboard`, `take_screenshot`.
- **`MEDIUM`**: `write_file` (внутри рабочей папки), `make_directory`, `open_app_or_url`, `set_clipboard`, `mouse_click`, `type_text`, `press_hotkey`.
- **`HIGH`**: `write_file` (вне рабочей папки), `delete_path`, `kill_process`, `run_command`.

### Жёсткие ограничения (действуют всегда)
- **Denylist команд**: блокируются явно разрушительные паттерны (`format C:`, `rm -rf /`, `del /s /q C:\`, `rd /s /q C:\`, `diskpart`, `bcdedit`, удаление `HKLM\SYSTEM`, fork-bomb).
- **Защита корней**: нельзя удалить корень диска (`C:\`, `/`) или домашний каталог пользователя целиком.
- **Лимит шагов**: `max_steps` (по умолчанию 12) предотвращает бесконечные циклы.
- **Emergency Stop**: кнопка «Стоп» в UI немедленно прерывает выполнение и отклоняет ожидающее подтверждение.
- **Аудит**: каждое предложение инструмента, решение пользователя и результат пишутся в `audit.jsonl`.

## 5. Упаковка и дистрибуция для Windows

1. **PyInstaller (`pc_agent.spec`)**: собирает `dist/LMStudioAgent/LMStudioAgent.exe` с включёнными статическими ресурсами UI и скрытыми импортами FastAPI/Uvicorn/OpenAI/WebView2.
2. **Inno Setup 6 (`installer/pc_agent.iss`)**: упаковывает папку в установщик `LMStudioAgent-Setup.exe` (русский и английский интерфейс, установка в `%LOCALAPPDATA%\Programs\LMStudioAgent` без обязательных прав администратора, ярлык на рабочем столе и в меню «Пуск», корректный деинсталлятор).
3. **GitHub Actions (`.github/workflows/build-windows-exe.yml`)**: автоматическая сборка на раннере `windows-latest` с прогоном `pytest` и выгрузкой готовых артефактов `LMStudioAgent-Setup-win64` и `LMStudioAgent-Portable-win64`.
4. **Локальная сборка (`scripts/build_windows.ps1`)**: скрипт для сборки `.exe` и установщика на Windows одной командой.
