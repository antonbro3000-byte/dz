# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for LM Studio PC Agent (Windows desktop bundle)."""

from pathlib import Path

ROOT = Path(SPECPATH)
SRC = ROOT / "src"

datas = [
    (str(SRC / "pc_agent" / "static"), "pc_agent/static"),
]

hiddenimports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "uvicorn.lifespan.off",
    "fastapi",
    "starlette",
    "anyio._backends._asyncio",
    "pydantic",
    "pydantic_settings",
    "openai",
    "httpx",
    "psutil",
    "webview",
    "pyautogui",
    "PIL.ImageGrab",
    "pyperclip",
]

a = Analysis(
    [str(SRC / "pc_agent" / "app.py")],
    pathex=[str(SRC)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pytest", "mypy", "ruff", "IPython", "jedi", "duckdb"],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="LMStudioAgent",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="LMStudioAgent",
)
