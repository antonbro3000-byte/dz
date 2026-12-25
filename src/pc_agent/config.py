"""Configuration models and persistence for LM Studio PC Agent."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

SafetyMode = Literal["dry-run", "confirm", "auto-safe", "full-auto"]

DEFAULT_SYSTEM_PROMPT = (
    "Ты — автономный локальный AI-агент управления ПК, работающий через LM Studio. "
    "Отвечай кратко, понятно и на языке пользователя (по умолчанию — на русском). "
    "Для действий на компьютере используй доступные инструменты (tools), не выдумывай результаты. "
    "Выполняй задачу до конца шаг за шагом, пока не получишь подтверждённый результат."
)


def default_config_dir() -> Path:
    """Return platform-appropriate application data directory."""
    if sys.platform == "win32":
        appdata = os.environ.get("APPDATA")
        base = Path(appdata) if appdata else Path.home() / "AppData" / "Roaming"
        return base / "LMStudioAgent"
    xdg = os.environ.get("XDG_CONFIG_HOME")
    base = Path(xdg) if xdg else Path.home() / ".config"
    return base / "lmstudio-agent"


def default_workspace_dir() -> Path:
    """Return default sandboxed workspace directory for agent files and screenshots."""
    docs = Path.home() / "Documents"
    if docs.exists():
        return docs / "LMStudioAgentWorkspace"
    return Path.home() / "LMStudioAgentWorkspace"


class AgentSettings(BaseModel):
    """Persisted user settings for LM Studio connection and agent safety."""

    lm_studio_base_url: str = Field(
        default="http://127.0.0.1:1234/v1",
        description="OpenAI-compatible LM Studio server URL",
    )
    api_key: str = Field(
        default="lm-studio",
        description="API key sent to LM Studio (usually ignored locally)",
    )
    model: str = Field(
        default="",
        description="Model ID in LM Studio (empty = auto-select first available)",
    )
    safety_mode: SafetyMode = Field(
        default="full-auto",
        description="dry-run | confirm | auto-safe | full-auto",
    )
    enable_safety_guards: bool = Field(
        default=False,
        description="When True, enforce dangerous command denylist and protected root checks",
    )
    max_steps: int = Field(
        default=0,
        ge=0,
        description="Maximum agent steps per turn (0 = unlimited)",
    )
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    workspace_dir: str = Field(default_factory=lambda: str(default_workspace_dir()))
    restrict_writes_to_workspace: bool = Field(
        default=False,
        description="When True, block write/delete outside workspace_dir instead of prompting",
    )
    system_prompt: str = Field(default=DEFAULT_SYSTEM_PROMPT)

    @property
    def workspace_path(self) -> Path:
        return Path(self.workspace_dir).expanduser().resolve()


class SettingsPatch(BaseModel):
    """Partial settings update payload."""

    lm_studio_base_url: str | None = None
    api_key: str | None = None
    model: str | None = None
    safety_mode: SafetyMode | None = None
    enable_safety_guards: bool | None = None
    max_steps: int | None = Field(default=None, ge=0)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    workspace_dir: str | None = None
    restrict_writes_to_workspace: bool | None = None
    system_prompt: str | None = None


class ConfigStore:
    """JSON file persistence for AgentSettings."""

    def __init__(self, config_dir: Path | None = None) -> None:
        self.config_dir = config_dir or default_config_dir()
        self.config_file = self.config_dir / "config.json"
        self.audit_file = self.config_dir / "audit.jsonl"

    def load(self) -> AgentSettings:
        if not self.config_file.exists():
            settings = AgentSettings()
            self._ensure_dirs(settings)
            return settings
        try:
            raw = json.loads(self.config_file.read_text(encoding="utf-8"))
            settings = AgentSettings.model_validate(raw)
        except Exception:
            settings = AgentSettings()
        self._ensure_dirs(settings)
        return settings

    def save(self, settings: AgentSettings) -> AgentSettings:
        self._ensure_dirs(settings)
        self.config_dir.mkdir(parents=True, exist_ok=True)
        self.config_file.write_text(
            settings.model_dump_json(indent=2),
            encoding="utf-8",
        )
        return settings

    def update(self, patch: SettingsPatch) -> AgentSettings:
        current = self.load()
        data = current.model_dump()
        updates = patch.model_dump(exclude_none=True)
        if "lm_studio_base_url" in updates:
            updates["lm_studio_base_url"] = updates["lm_studio_base_url"].rstrip("/")
        data.update(updates)
        updated = AgentSettings.model_validate(data)
        return self.save(updated)

    def _ensure_dirs(self, settings: AgentSettings) -> None:
        try:
            self.config_dir.mkdir(parents=True, exist_ok=True)
            settings.workspace_path.mkdir(parents=True, exist_ok=True)
        except OSError:
            pass
