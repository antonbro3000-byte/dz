"""System tools: info, processes, shell commands, opening apps/URLs."""

from __future__ import annotations

import os
import platform
import subprocess
import sys
import webbrowser
from typing import Any

import psutil

from pc_agent.security import RiskLevel, check_dangerous_command, resolve_user_path
from pc_agent.tools.base import ToolContext, ToolResult, ToolSpec


def _command_guard(args: dict[str, Any], _ctx: ToolContext) -> str | None:
    command = str(args.get("command", "")).strip()
    if not command:
        return "Пустая команда."
    reason = check_dangerous_command(command)
    if reason:
        return f"Команда заблокирована политикой безопасности: {reason}"
    return None


def _get_system_info(_args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    vm = psutil.virtual_memory()
    disk = psutil.disk_usage(str(ctx.workspace.anchor or ctx.workspace))
    info = {
        "os": f"{platform.system()} {platform.release()}",
        "machine": platform.machine(),
        "python": platform.python_version(),
        "cpu_count": psutil.cpu_count(logical=True),
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_total_gb": round(vm.total / (1024**3), 2),
        "ram_used_gb": round(vm.used / (1024**3), 2),
        "ram_percent": vm.percent,
        "disk_total_gb": round(disk.total / (1024**3), 2),
        "disk_free_gb": round(disk.free / (1024**3), 2),
        "workspace": str(ctx.workspace),
    }
    output = (
        f"ОС: {info['os']} ({info['machine']})\n"
        f"CPU: {info['cpu_count']} потоков, нагрузка {info['cpu_percent']}%\n"
        f"RAM: {info['ram_used_gb']} / {info['ram_total_gb']} ГБ ({info['ram_percent']}%)\n"
        f"Диск: свободно {info['disk_free_gb']} из {info['disk_total_gb']} ГБ\n"
        f"Рабочая папка: {info['workspace']}"
    )
    return ToolResult(ok=True, output=output, data=info)


def _list_processes(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    needle = str(args.get("filter_name") or "").strip().lower()
    limit = int(args.get("limit", 100))
    rows: list[dict[str, Any]] = []
    for proc in psutil.process_iter(["pid", "name", "memory_info"]):
        try:
            name = proc.info["name"] or ""
            if needle and needle not in name.lower():
                continue
            mem = proc.info["memory_info"]
            ram_mb = round(mem.rss / (1024**2), 1) if mem else 0.0
            rows.append({"pid": proc.info["pid"], "name": name, "ram_mb": ram_mb})
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    rows.sort(key=lambda r: r["ram_mb"], reverse=True)
    top = rows if limit <= 0 else rows[:limit]
    if not top:
        return ToolResult(ok=True, output="Подходящих процессов не найдено.")
    lines = [f"{r['pid']:>6}  {r['ram_mb']:>7.1f} MB  {r['name']}" for r in top]
    return ToolResult(
        ok=True,
        output=f"Процессы (показано {len(top)} из {len(rows)}):\n" + "\n".join(lines),
        data={"processes": top, "total": len(rows)},
    )


def _kill_process(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    pid = int(args.get("pid", 0))
    if pid <= 0:
        return ToolResult(ok=False, output="Некорректный PID.")
    if pid == os.getpid():
        return ToolResult(ok=False, output="Нельзя завершить сам процесс агента.")
    try:
        proc = psutil.Process(pid)
        name = proc.name()
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except psutil.TimeoutExpired:
            proc.kill()
        return ToolResult(ok=True, output=f"Процесс завершён: {name} (PID {pid})")
    except psutil.NoSuchProcess:
        return ToolResult(ok=False, output=f"Процесс PID {pid} не найден.")
    except psutil.AccessDenied:
        return ToolResult(ok=False, output=f"Нет прав на завершение PID {pid}.")


def _run_command(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    command = str(args.get("command", "")).strip()
    timeout_raw = int(args.get("timeout_sec", 0))
    timeout_val: int | None = None if timeout_raw <= 0 else timeout_raw
    raw_cwd = str(args.get("cwd") or ctx.workspace)
    cwd = resolve_user_path(raw_cwd, ctx.workspace)
    if not cwd.exists() or not cwd.is_dir():
        cwd = ctx.workspace

    if sys.platform == "win32":
        shell_cmd = ["powershell", "-NoProfile", "-Command", command]
    else:
        shell_cmd = ["sh", "-c", command]

    run_kwargs: dict[str, Any] = {
        "cwd": str(cwd),
        "capture_output": True,
        "text": True,
        "timeout": timeout_val,
        "errors": "replace",
    }
    if sys.platform == "win32":
        run_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)

    try:
        completed = subprocess.run(shell_cmd, **run_kwargs)
    except subprocess.TimeoutExpired:
        return ToolResult(ok=False, output=f"Команда превысила таймаут ({timeout_val} сек).")
    except OSError as exc:
        return ToolResult(ok=False, output=f"Не удалось запустить команду: {exc}")

    stdout = completed.stdout.strip()
    stderr = completed.stderr.strip()
    parts = [f"Код выхода: {completed.returncode}"]
    if stdout:
        parts.append(f"STDOUT:\n{stdout}")
    if stderr:
        parts.append(f"STDERR:\n{stderr}")
    return ToolResult(
        ok=completed.returncode == 0,
        output="\n\n".join(parts),
        data={"returncode": completed.returncode, "cwd": str(cwd)},
    )


def _open_app_or_url(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    target = str(args.get("target", "")).strip()
    if not target:
        return ToolResult(ok=False, output="Не указана цель (URL, файл или приложение).")

    if target.startswith(("http://", "https://")):
        ok = webbrowser.open(target)
        return ToolResult(
            ok=ok,
            output=f"Открыт URL в браузере: {target}"
            if ok
            else f"Не удалось открыть URL: {target}",
        )

    candidate = resolve_user_path(target, ctx.workspace)
    try:
        if sys.platform == "win32":
            os.startfile(str(candidate) if candidate.exists() else target)  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(candidate) if candidate.exists() else target])
        else:
            subprocess.Popen(["xdg-open", str(candidate) if candidate.exists() else target])
        return ToolResult(ok=True, output=f"Запущено/открыто: {target}")
    except OSError as exc:
        return ToolResult(ok=False, output=f"Не удалось открыть '{target}': {exc}")


def build_system_tools() -> list[ToolSpec]:
    return [
        ToolSpec(
            name="get_system_info",
            description="Получить информацию о ПК: ОС, CPU, оперативная память и свободное место.",
            category="system",
            default_risk=RiskLevel.LOW,
            handler=_get_system_info,
            parameters={"type": "object", "properties": {}},
        ),
        ToolSpec(
            name="list_processes",
            description="Показать запущенные процессы (сортировка по потреблению RAM).",
            category="system",
            default_risk=RiskLevel.LOW,
            handler=_list_processes,
            parameters={
                "type": "object",
                "properties": {
                    "filter_name": {
                        "type": "string",
                        "description": "Фильтр по части имени процесса (например, 'chrome').",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Максимум процессов (0 = все).",
                        "default": 100,
                    },
                },
            },
        ),
        ToolSpec(
            name="kill_process",
            description="Завершить процесс по его PID.",
            category="system",
            default_risk=RiskLevel.HIGH,
            handler=_kill_process,
            parameters={
                "type": "object",
                "properties": {
                    "pid": {"type": "integer", "description": "PID процесса."},
                },
                "required": ["pid"],
            },
        ),
        ToolSpec(
            name="run_command",
            description="Выполнить команду в PowerShell (на Windows) или shell (на Linux/macOS).",
            category="system",
            default_risk=RiskLevel.HIGH,
            guard=_command_guard,
            handler=_run_command,
            parameters={
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "Команда для выполнения."},
                    "timeout_sec": {
                        "type": "integer",
                        "description": "Таймаут в секундах (0 = без лимита).",
                        "default": 0,
                    },
                    "cwd": {"type": "string", "description": "Рабочая папка команды."},
                },
                "required": ["command"],
            },
        ),
        ToolSpec(
            name="open_app_or_url",
            description="Открыть веб-сайт (URL), файл или приложение на ПК.",
            category="system",
            default_risk=RiskLevel.MEDIUM,
            handler=_open_app_or_url,
            parameters={
                "type": "object",
                "properties": {
                    "target": {
                        "type": "string",
                        "description": "URL (https://...), имя приложения (notepad) или путь.",
                    },
                },
                "required": ["target"],
            },
        ),
    ]
