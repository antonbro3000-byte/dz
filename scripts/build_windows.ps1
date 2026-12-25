# Сборка портативного .exe (PyInstaller) и установщика Windows (Inno Setup 6)
$ErrorActionPreference = "Stop"

Write-Host "==> 1/4 Установка зависимостей проекта (desktop + build)" -ForegroundColor Cyan
if (Get-Command uv -ErrorAction SilentlyContinue) {
    uv sync --extra desktop --extra build
    $PyInstaller = ".\.venv\Scripts\pyinstaller.exe"
    $Pytest = ".\.venv\Scripts\pytest.exe"
} else {
    python -m venv .venv
    .\.venv\Scripts\pip install --upgrade pip
    .\.venv\Scripts\pip install -e ".[desktop,build]"
    $PyInstaller = ".\.venv\Scripts\pyinstaller.exe"
    $Pytest = ".\.venv\Scripts\pytest.exe"
}

Write-Host "==> 2/4 Прогон тестов" -ForegroundColor Cyan
if (Test-Path $Pytest) {
    & $Pytest -q
}

Write-Host "==> 3/4 Сборка dist\LMStudioAgent\LMStudioAgent.exe" -ForegroundColor Cyan
& $PyInstaller --clean --noconfirm pc_agent.spec

Write-Host "==> 4/4 Сборка установщика dist-installer\LMStudioAgent-Setup.exe" -ForegroundColor Cyan
$IsccCandidates = @(
    "iscc",
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
)
$Iscc = $null
foreach ($cand in $IsccCandidates) {
    if (Get-Command $cand -ErrorAction SilentlyContinue) {
        $Iscc = (Get-Command $cand).Source
        break
    }
    if (Test-Path $cand) {
        $Iscc = $cand
        break
    }
}

if (-not $Iscc) {
    Write-Warning "Inno Setup 6 (ISCC.exe) не найден. Установите его командой: winget install JRSoftware.InnoSetup"
    Write-Host "Портативная сборка готова в: dist\LMStudioAgent\LMStudioAgent.exe" -ForegroundColor Green
    exit 0
}

& $Iscc installer\pc_agent.iss
Write-Host "Готово! Установщик: dist-installer\LMStudioAgent-Setup.exe" -ForegroundColor Green
