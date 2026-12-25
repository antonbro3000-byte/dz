# dz — LM Studio PC Agent (+ Python / AI Dev Kit)

Локальный AI-агент для управления ПК с помощью нейросети из **LM Studio** (OpenAI-compatible API), спроектированный по принципу **Safety-first & Local-first**, с веб- и десктоп-интерфейсом, подтверждением рискованных действий (Human-in-the-Loop) и конвейером сборки установщика Windows (`.exe`).

- Архитектура и модель безопасности: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Проверенный Python/AI dev-стек: `.venv/bin/dz-doctor`

## Возможности агента

- **Подключение к LM Studio**: автопроверка сервера (`http://127.0.0.1:1234/v1`), выбор загруженной модели и цикл native tool calling.
- **17 инструментов управления ПК**:
  - Файлы: `list_directory`, `read_file`, `search_files`, `write_file`, `make_directory`, `delete_path`
  - Система: `get_system_info`, `list_processes`, `kill_process`, `run_command` (PowerShell / sh), `open_app_or_url`
  - Рабочий стол: `get_clipboard`, `set_clipboard`, `take_screenshot`, `mouse_click`, `type_text`, `press_hotkey`
- **Безопасность**:
  - Режимы: `dry-run`, `confirm` (по умолчанию), `auto-safe`
  - Жёсткий denylist разрушительных команд и защита корней диска / системных папок
  - Кнопка экстренной остановки **«Стоп»**
  - Полный журнал аудита `audit.jsonl`

## Быстрый старт (разработка и тест)

```bash
# Синхронизировать окружение
.venv/bin/uv sync --inexact

# Запустить UI + сервер локально
.venv/bin/lmstudio-agent --browser

# Либо только сервер (без открытия браузера)
.venv/bin/lmstudio-agent --headless --host 0.0.0.0 --port 8765

# Проверки окружения и кода
.venv/bin/dz-doctor
.venv/bin/pytest -v
.venv/bin/ruff check .
.venv/bin/mypy src tests
```

## Сборка установщика Windows (`.exe`)

Репозиторий включает готовый pipeline сборки под Windows x64:
- **`pc_agent.spec`** — сборка `dist\LMStudioAgent\LMStudioAgent.exe` через PyInstaller
- **`installer/pc_agent.iss`** — сборка установщика `dist-installer\LMStudioAgent-Setup.exe` через Inno Setup 6 (русский/английский мастер, установка без прав администратора, ярлыки)
- **`scripts/build_windows.ps1`** — локальная сборка на Windows одной командой:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\build_windows.ps1
  ```
- **`.github/workflows/build-windows-exe.yml`** — автоматическая сборка в GitHub Actions на `windows-latest` с загрузкой готовых артефактов `LMStudioAgent-Setup-win64` и `LMStudioAgent-Portable-win64`
