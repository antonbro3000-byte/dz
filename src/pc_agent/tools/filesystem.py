"""Filesystem tools for listing, reading, searching, creating, writing, and deleting."""

from __future__ import annotations

import shutil
from typing import Any

from pc_agent.security import (
    RiskLevel,
    is_protected_root,
    is_within_directory,
    resolve_user_path,
)
from pc_agent.tools.base import ToolContext, ToolResult, ToolSpec


def _write_risk(args: dict[str, Any], ctx: ToolContext) -> RiskLevel:
    raw = str(args.get("path", ""))
    if not raw:
        return RiskLevel.HIGH
    target = resolve_user_path(raw, ctx.workspace)
    if is_within_directory(target, ctx.workspace):
        return RiskLevel.MEDIUM
    return RiskLevel.HIGH


def _write_guard(args: dict[str, Any], ctx: ToolContext) -> str | None:
    raw = str(args.get("path", "")).strip()
    if not raw:
        return "Не указан путь к файлу."
    target = resolve_user_path(raw, ctx.workspace)
    if is_protected_root(target):
        return f"Запись в защищённый системный каталог запрещена: {target}"
    if ctx.restrict_writes_to_workspace and not is_within_directory(target, ctx.workspace):
        return f"Запись вне рабочей папки ({ctx.workspace}) запрещена настройками."
    return None


def _delete_guard(args: dict[str, Any], ctx: ToolContext) -> str | None:
    raw = str(args.get("path", "")).strip()
    if not raw:
        return "Не указан путь для удаления."
    target = resolve_user_path(raw, ctx.workspace)
    if is_protected_root(target):
        return f"Удаление защищённого системного/корневого пути запрещено: {target}"
    if target == ctx.workspace.resolve():
        return "Нельзя удалить саму рабочую папку агента."
    if ctx.restrict_writes_to_workspace and not is_within_directory(target, ctx.workspace):
        return f"Удаление вне рабочей папки ({ctx.workspace}) запрещено настройками."
    return None


def _list_directory(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw_path = str(args.get("path") or ctx.workspace)
    max_entries = int(args.get("max_entries", 500))
    target = resolve_user_path(raw_path, ctx.workspace)
    if not target.exists():
        return ToolResult(ok=False, output=f"Путь не найден: {target}")
    if not target.is_dir():
        return ToolResult(ok=False, output=f"Это не папка: {target}")

    try:
        items = sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
    except OSError as exc:
        return ToolResult(ok=False, output=f"Не удалось прочитать папку: {exc}")

    shown = items if max_entries <= 0 else items[:max_entries]
    lines: list[str] = []
    entries: list[dict[str, Any]] = []
    for item in shown:
        kind = "DIR" if item.is_dir() else "FILE"
        try:
            size = item.stat().st_size if item.is_file() else None
        except OSError:
            size = None
        suffix = f" ({size} B)" if size is not None else "/"
        lines.append(f"[{kind}] {item.name}{suffix}")
        entries.append({"name": item.name, "kind": kind.lower(), "size": size})

    truncated = max_entries > 0 and len(items) > max_entries
    header = f"Содержимое {target} ({len(items)} объектов):"
    if truncated:
        lines.append(f"... и ещё {len(items) - max_entries}")
    return ToolResult(
        ok=True,
        output="\n".join([header, *lines]),
        data={"path": str(target), "entries": entries, "total": len(items)},
    )


def _read_file(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw_path = str(args.get("path", "")).strip()
    max_chars = int(args.get("max_chars", 0))
    if not raw_path:
        return ToolResult(ok=False, output="Не указан путь к файлу.")
    target = resolve_user_path(raw_path, ctx.workspace)
    if not target.exists():
        return ToolResult(ok=False, output=f"Файл не найден: {target}")
    if not target.is_file():
        return ToolResult(ok=False, output=f"Это не файл: {target}")
    try:
        text = target.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return ToolResult(ok=False, output=f"Ошибка чтения файла: {exc}")

    truncated = max_chars > 0 and len(text) > max_chars
    snippet = text[:max_chars] if truncated else text
    note = f"\n...[обрезано, всего {len(text)} симв.]" if truncated else ""
    return ToolResult(
        ok=True,
        output=f"Файл: {target}\n\n{snippet}{note}",
        data={"path": str(target), "length": len(text), "truncated": truncated},
    )


def _write_file(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw_path = str(args.get("path", "")).strip()
    content = str(args.get("content", ""))
    append = bool(args.get("append", False))
    target = resolve_user_path(raw_path, ctx.workspace)
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        mode = "a" if append else "w"
        with target.open(mode, encoding="utf-8") as fh:
            fh.write(content)
    except OSError as exc:
        return ToolResult(ok=False, output=f"Ошибка записи файла: {exc}")

    action = "Дописано в файл" if append else "Записан файл"
    return ToolResult(
        ok=True,
        output=f"{action}: {target} ({len(content)} симв.)",
        data={"path": str(target), "chars": len(content), "append": append},
    )


def _make_directory(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw_path = str(args.get("path", "")).strip()
    if not raw_path:
        return ToolResult(ok=False, output="Не указан путь папки.")
    target = resolve_user_path(raw_path, ctx.workspace)
    if ctx.restrict_writes_to_workspace and not is_within_directory(target, ctx.workspace):
        return ToolResult(
            ok=False,
            output=f"Создание папок вне рабочей папки ({ctx.workspace}) запрещено.",
        )
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return ToolResult(ok=False, output=f"Не удалось создать папку: {exc}")
    return ToolResult(ok=True, output=f"Папка готова: {target}", data={"path": str(target)})


def _search_files(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    pattern = str(args.get("pattern", "*")).strip() or "*"
    raw_dir = str(args.get("directory") or ctx.workspace)
    max_results = int(args.get("max_results", 500))
    root = resolve_user_path(raw_dir, ctx.workspace)
    if not root.exists() or not root.is_dir():
        return ToolResult(ok=False, output=f"Папка не найдена: {root}")

    matches: list[str] = []
    try:
        for path in root.rglob(pattern):
            matches.append(str(path))
            if max_results > 0 and len(matches) >= max_results:
                break
    except OSError as exc:
        return ToolResult(ok=False, output=f"Ошибка поиска: {exc}")

    if not matches:
        return ToolResult(ok=True, output=f"По шаблону '{pattern}' в {root} ничего не найдено.")
    return ToolResult(
        ok=True,
        output=f"Найдено ({len(matches)}):\n" + "\n".join(matches),
        data={"matches": matches, "root": str(root)},
    )


def _delete_path(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw_path = str(args.get("path", "")).strip()
    target = resolve_user_path(raw_path, ctx.workspace)
    if not target.exists():
        return ToolResult(ok=False, output=f"Путь не найден: {target}")
    try:
        if target.is_dir() and not target.is_symlink():
            shutil.rmtree(target)
        else:
            target.unlink()
    except OSError as exc:
        return ToolResult(ok=False, output=f"Ошибка удаления: {exc}")
    return ToolResult(ok=True, output=f"Удалено: {target}", data={"deleted": str(target)})


def build_filesystem_tools() -> list[ToolSpec]:
    return [
        ToolSpec(
            name="list_directory",
            description=(
                "Показать список файлов и папок в указанном каталоге. "
                "Если путь не передан — используется рабочая папка агента."
            ),
            category="files",
            default_risk=RiskLevel.LOW,
            handler=_list_directory,
            parameters={
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Путь к папке (абсолютный или относительно рабочей папки).",
                    },
                    "max_entries": {
                        "type": "integer",
                        "description": "Максимум элементов в ответе (0 = все).",
                        "default": 500,
                    },
                },
            },
        ),
        ToolSpec(
            name="read_file",
            description="Прочитать текстовый файл с диска.",
            category="files",
            default_risk=RiskLevel.LOW,
            handler=_read_file,
            parameters={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Путь к файлу."},
                    "max_chars": {
                        "type": "integer",
                        "description": "Максимум символов для чтения (0 = весь файл).",
                        "default": 0,
                    },
                },
                "required": ["path"],
            },
        ),
        ToolSpec(
            name="search_files",
            description="Найти файлы по glob-шаблону (например, '*.pdf' или '*report*').",
            category="files",
            default_risk=RiskLevel.LOW,
            handler=_search_files,
            parameters={
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "Glob-шаблон имени файла."},
                    "directory": {"type": "string", "description": "Стартовая папка поиска."},
                    "max_results": {
                        "type": "integer",
                        "description": "Максимум результатов (0 = все).",
                        "default": 500,
                    },
                },
                "required": ["pattern"],
            },
        ),
        ToolSpec(
            name="write_file",
            description="Создать, перезаписать или дополнить текстовый файл.",
            category="files",
            default_risk=RiskLevel.MEDIUM,
            risk_evaluator=_write_risk,
            guard=_write_guard,
            handler=_write_file,
            parameters={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Путь к файлу."},
                    "content": {"type": "string", "description": "Текстовое содержимое."},
                    "append": {
                        "type": "boolean",
                        "description": "True — дописать в конец, False — перезаписать.",
                        "default": False,
                    },
                },
                "required": ["path", "content"],
            },
        ),
        ToolSpec(
            name="make_directory",
            description="Создать папку (включая недостающие родительские папки).",
            category="files",
            default_risk=RiskLevel.MEDIUM,
            handler=_make_directory,
            parameters={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Путь создаваемой папки."},
                },
                "required": ["path"],
            },
        ),
        ToolSpec(
            name="delete_path",
            description="Удалить файл или папку.",
            category="files",
            default_risk=RiskLevel.HIGH,
            guard=_delete_guard,
            handler=_delete_path,
            parameters={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Путь к файлу или папке."},
                },
                "required": ["path"],
            },
        ),
    ]
