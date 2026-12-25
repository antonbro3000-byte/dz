"""Safety guardrails, path checks, command denylist, and JSONL audit logger."""

from __future__ import annotations

import contextlib
import json
import re
from datetime import UTC, datetime
from enum import StrEnum
from pathlib import Path
from typing import Any

from pc_agent.config import SafetyMode


class RiskLevel(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


# Clearly catastrophic commands blocked unconditionally across all safety modes.
_DANGEROUS_COMMAND_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bformat(\.com)?\s+[a-z]:", re.IGNORECASE), "Форматирование диска"),
    (re.compile(r"\bdiskpart\b", re.IGNORECASE), "Изменение разделов диска (diskpart)"),
    (re.compile(r"\bbcdedit\b", re.IGNORECASE), "Изменение загрузчика Windows (bcdedit)"),
    (
        re.compile(r"\breg\s+delete\s+hklm\\(system|software|sam)\b", re.IGNORECASE),
        "Удаление системного раздела реестра",
    ),
    (
        re.compile(r"\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(/|\*|~|\$home)(\s|$)", re.IGNORECASE),
        "Рекурсивное удаление корневого/домашнего каталога",
    ),
    (
        re.compile(r"\b(del|erase|rmdir|rd)\b.*(\s/[sq].*){2,}\s+[a-z]:\\(\s|$)", re.IGNORECASE),
        "Рекурсивное удаление корня диска Windows",
    ),
    (
        re.compile(r"remove-item\b.*-recurse.*-force.*\s+[a-z]:\\(\s|$)", re.IGNORECASE),
        "Рекурсивное удаление корня диска (PowerShell)",
    ),
    (re.compile(r":\(\)\s*\{\s*:\|:&\s*\};:", re.IGNORECASE), "Fork-bomb"),
    (re.compile(r"\bmkfs(\.[a-z0-9]+)?\b", re.IGNORECASE), "Создание файловой системы (mkfs)"),
    (
        re.compile(r"\bdd\s+.*of=/dev/(sd|nvme|hd)", re.IGNORECASE),
        "Прямая запись в блочное устройство",
    ),
]


def check_dangerous_command(command: str) -> str | None:
    """Return human-readable reason if command matches hard denylist, else None."""
    normalized = " ".join(command.strip().split())
    for pattern, reason in _DANGEROUS_COMMAND_PATTERNS:
        if pattern.search(normalized):
            return reason
    return None


def resolve_user_path(raw_path: str, workspace: Path) -> Path:
    """Resolve a path; relative paths resolve inside the agent workspace."""
    expanded = Path(raw_path).expanduser()
    if expanded.is_absolute():
        return expanded.resolve()
    return (workspace / expanded).resolve()


def is_within_directory(path: Path, parent: Path) -> bool:
    """Check whether resolved `path` is inside (or equal to) resolved `parent`."""
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def is_protected_root(path: Path) -> bool:
    """Protect filesystem roots, Windows system folders, and home root from deletion."""
    resolved = path.resolve()
    if resolved == resolved.parent:
        return True
    home = Path.home().resolve()
    if resolved == home:
        return True
    protected_names = {"windows", "system32", "program files", "program files (x86)"}
    return resolved.parent == resolved.parent.parent and resolved.name.lower() in protected_names


def requires_confirmation(risk: RiskLevel, mode: SafetyMode) -> bool:
    """Determine whether an action requires explicit user approval."""
    if mode in ("dry-run", "full-auto"):
        return False
    if mode == "confirm":
        return risk in (RiskLevel.MEDIUM, RiskLevel.HIGH)
    # auto-safe: allow LOW & MEDIUM automatically, still gate HIGH
    return risk == RiskLevel.HIGH


class AuditLogger:
    """Append-only JSONL audit log for all agent tool proposals and outcomes."""

    def __init__(self, log_path: Path) -> None:
        self.log_path = log_path
        with contextlib.suppress(OSError):
            self.log_path.parent.mkdir(parents=True, exist_ok=True)

    def record(
        self,
        event: str,
        *,
        tool: str | None = None,
        risk: str | None = None,
        arguments: dict[str, Any] | None = None,
        decision: str | None = None,
        summary: str | None = None,
        ok: bool | None = None,
    ) -> dict[str, Any]:
        entry: dict[str, Any] = {
            "ts": datetime.now(UTC).isoformat(),
            "event": event,
        }
        if tool is not None:
            entry["tool"] = tool
        if risk is not None:
            entry["risk"] = risk
        if arguments is not None:
            entry["arguments"] = arguments
        if decision is not None:
            entry["decision"] = decision
        if summary is not None:
            entry["summary"] = summary[:1000]
        if ok is not None:
            entry["ok"] = ok

        try:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            with self.log_path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except OSError:
            pass
        return entry

    def tail(self, limit: int = 100) -> list[dict[str, Any]]:
        if not self.log_path.exists():
            return []
        try:
            lines = self.log_path.read_text(encoding="utf-8").splitlines()
        except OSError:
            return []
        entries: list[dict[str, Any]] = []
        for line in lines[-limit:]:
            try:
                entries.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        entries.reverse()
        return entries
