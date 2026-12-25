"""Tests for security guardrails, path rules, command denylist, and audit logger."""

from __future__ import annotations

from pathlib import Path

from pc_agent.security import (
    AuditLogger,
    RiskLevel,
    check_dangerous_command,
    is_protected_root,
    is_within_directory,
    requires_confirmation,
)


def test_dangerous_command_denylist_blocks_catastrophic_commands() -> None:
    assert check_dangerous_command("format C: /fs:NTFS") is not None
    assert check_dangerous_command("rm -rf /") is not None
    assert check_dangerous_command("del /s /q C:\\") is not None
    assert check_dangerous_command("diskpart") is not None
    assert check_dangerous_command("reg delete HKLM\\SYSTEM\\CurrentControlSet") is not None
    assert check_dangerous_command("echo hello world") is None
    assert check_dangerous_command("dir C:\\Users") is None


def test_workspace_and_protected_root_checks(tmp_path: Path) -> None:
    inside = tmp_path / "notes" / "todo.txt"
    outside = tmp_path.parent / "other.txt"
    assert is_within_directory(inside, tmp_path) is True
    assert is_within_directory(outside, tmp_path) is False
    assert is_protected_root(Path(tmp_path.anchor)) is True
    assert is_protected_root(Path.home()) is True
    assert is_protected_root(inside) is False


def test_requires_confirmation_matrix() -> None:
    assert requires_confirmation(RiskLevel.LOW, "dry-run") is False
    assert requires_confirmation(RiskLevel.HIGH, "dry-run") is False

    assert requires_confirmation(RiskLevel.LOW, "confirm") is False
    assert requires_confirmation(RiskLevel.MEDIUM, "confirm") is True
    assert requires_confirmation(RiskLevel.HIGH, "confirm") is True

    assert requires_confirmation(RiskLevel.LOW, "auto-safe") is False
    assert requires_confirmation(RiskLevel.MEDIUM, "auto-safe") is False
    assert requires_confirmation(RiskLevel.HIGH, "auto-safe") is True

    assert requires_confirmation(RiskLevel.LOW, "full-auto") is False
    assert requires_confirmation(RiskLevel.MEDIUM, "full-auto") is False
    assert requires_confirmation(RiskLevel.HIGH, "full-auto") is False


def test_audit_logger_roundtrip(tmp_path: Path) -> None:
    logger = AuditLogger(tmp_path / "audit.jsonl")
    logger.record("tool_executed", tool="read_file", risk="low", summary="ok", ok=True)
    logger.record("tool_denied", tool="run_command", risk="high", decision="denied", ok=False)
    entries = logger.tail(limit=10)
    assert len(entries) == 2
    assert entries[0]["tool"] == "run_command"
    assert entries[1]["tool"] == "read_file"
