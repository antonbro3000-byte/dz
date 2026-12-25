"""Desktop GUI & clipboard tools with graceful optional dependency adapters."""

from __future__ import annotations

import importlib
from datetime import datetime
from typing import Any

from pc_agent.security import RiskLevel
from pc_agent.tools.base import ToolContext, ToolResult, ToolSpec


def _optional_module(name: str) -> Any | None:
    try:
        return importlib.import_module(name)
    except Exception:
        return None


def desktop_capabilities() -> dict[str, bool]:
    """Report which optional desktop automation modules are available."""
    return {
        "clipboard": _optional_module("pyperclip") is not None,
        "screenshot": _optional_module("PIL.ImageGrab") is not None,
        "gui_control": _optional_module("pyautogui") is not None,
    }


def _get_clipboard(_args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pyperclip = _optional_module("pyperclip")
    if pyperclip is None:
        return ToolResult(
            ok=False,
            output="Модуль pyperclip не установлен (установите extras 'desktop').",
        )
    try:
        content = str(pyperclip.paste())
        return ToolResult(
            ok=True,
            output=f"Буфер обмена ({len(content)} симв.):\n{content[:4000]}",
            data={"length": len(content)},
        )
    except Exception as exc:
        return ToolResult(ok=False, output=f"Не удалось прочитать буфер обмена: {exc}")


def _set_clipboard(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pyperclip = _optional_module("pyperclip")
    if pyperclip is None:
        return ToolResult(
            ok=False,
            output="Модуль pyperclip не установлен (установите extras 'desktop').",
        )
    text = str(args.get("text", ""))
    try:
        pyperclip.copy(text)
        return ToolResult(ok=True, output=f"Скопировано в буфер обмена ({len(text)} симв.).")
    except Exception as exc:
        return ToolResult(ok=False, output=f"Не удалось записать в буфер обмена: {exc}")


def _take_screenshot(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    image_grab = _optional_module("PIL.ImageGrab")
    if image_grab is None:
        return ToolResult(
            ok=False,
            output="Модуль Pillow (ImageGrab) не установлен (установите extras 'desktop').",
        )
    shots_dir = ctx.workspace / "screenshots"
    shots_dir.mkdir(parents=True, exist_ok=True)
    raw_name = str(args.get("filename") or "").strip()
    if not raw_name:
        raw_name = f"shot_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png"
    if not raw_name.lower().endswith(".png"):
        raw_name += ".png"
    out_path = shots_dir / _safe_filename(raw_name)
    try:
        img = image_grab.grab()
        img.save(str(out_path))
        width, height = img.size
        return ToolResult(
            ok=True,
            output=f"Скриншот сохранён: {out_path} ({width}x{height})",
            data={"path": str(out_path), "width": width, "height": height},
        )
    except Exception as exc:
        return ToolResult(ok=False, output=f"Ошибка создания скриншота: {exc}")


def _safe_filename(name: str) -> str:
    return name.replace("/", "_").replace("\\", "_").replace("..", "_")


def _mouse_click(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pyautogui = _optional_module("pyautogui")
    if pyautogui is None:
        return ToolResult(
            ok=False,
            output="Модуль pyautogui не установлен (установите extras 'desktop').",
        )
    x = int(args["x"])
    y = int(args["y"])
    button = str(args.get("button", "left"))
    if button not in ("left", "right", "middle"):
        return ToolResult(ok=False, output=f"Неподдерживаемая кнопка мыши: {button}")
    try:
        pyautogui.click(x=x, y=y, button=button)
        return ToolResult(ok=True, output=f"Клик {button} по координатам ({x}, {y}).")
    except Exception as exc:
        return ToolResult(ok=False, output=f"Ошибка клика мыши: {exc}")


def _type_text(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pyautogui = _optional_module("pyautogui")
    if pyautogui is None:
        return ToolResult(
            ok=False,
            output="Модуль pyautogui не установлен (установите extras 'desktop').",
        )
    text = str(args.get("text", ""))
    try:
        pyautogui.write(text, interval=0.02)
        return ToolResult(ok=True, output=f"Введён текст ({len(text)} симв.).")
    except Exception as exc:
        return ToolResult(ok=False, output=f"Ошибка ввода текста: {exc}")


def _press_hotkey(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pyautogui = _optional_module("pyautogui")
    if pyautogui is None:
        return ToolResult(
            ok=False,
            output="Модуль pyautogui не установлен (установите extras 'desktop').",
        )
    keys = args.get("keys")
    if not isinstance(keys, list) or not keys:
        return ToolResult(
            ok=False, output="Укажите непустой список клавиш (например, ['ctrl','c'])."
        )
    cleaned = [str(k).strip().lower() for k in keys if str(k).strip()]
    try:
        pyautogui.hotkey(*cleaned)
        return ToolResult(ok=True, output=f"Нажата комбинация: {' + '.join(cleaned)}")
    except Exception as exc:
        return ToolResult(ok=False, output=f"Ошибка нажатия клавиш: {exc}")


def build_desktop_tools() -> list[ToolSpec]:
    return [
        ToolSpec(
            name="get_clipboard",
            description="Прочитать текст из системного буфера обмена.",
            category="desktop",
            default_risk=RiskLevel.LOW,
            handler=_get_clipboard,
            parameters={"type": "object", "properties": {}},
        ),
        ToolSpec(
            name="set_clipboard",
            description="Поместить текст в системный буфер обмена.",
            category="desktop",
            default_risk=RiskLevel.MEDIUM,
            handler=_set_clipboard,
            parameters={
                "type": "object",
                "properties": {
                    "text": {"type": "string", "description": "Текст для копирования."},
                },
                "required": ["text"],
            },
        ),
        ToolSpec(
            name="take_screenshot",
            description="Сделать скриншот экрана и сохранить в рабочую папку screenshots/.",
            category="desktop",
            default_risk=RiskLevel.LOW,
            handler=_take_screenshot,
            parameters={
                "type": "object",
                "properties": {
                    "filename": {"type": "string", "description": "Имя PNG-файла (необязательно)."},
                },
            },
        ),
        ToolSpec(
            name="mouse_click",
            description="Нажать кнопку мыши по экранным координатам (x, y).",
            category="desktop",
            default_risk=RiskLevel.MEDIUM,
            handler=_mouse_click,
            parameters={
                "type": "object",
                "properties": {
                    "x": {"type": "integer"},
                    "y": {"type": "integer"},
                    "button": {
                        "type": "string",
                        "enum": ["left", "right", "middle"],
                        "default": "left",
                    },
                },
                "required": ["x", "y"],
            },
        ),
        ToolSpec(
            name="type_text",
            description="Напечатать текст с клавиатуры в активное окно.",
            category="desktop",
            default_risk=RiskLevel.MEDIUM,
            handler=_type_text,
            parameters={
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                },
                "required": ["text"],
            },
        ),
        ToolSpec(
            name="press_hotkey",
            description="Нажать горячую клавишу, например ['ctrl', 's'] или ['alt', 'tab'].",
            category="desktop",
            default_risk=RiskLevel.MEDIUM,
            handler=_press_hotkey,
            parameters={
                "type": "object",
                "properties": {
                    "keys": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Список клавиш комбинации.",
                    },
                },
                "required": ["keys"],
            },
        ),
    ]
