"""Base types for PC Agent tools."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pc_agent.security import RiskLevel


@dataclass(slots=True)
class ToolContext:
    """Execution context injected into every tool call."""

    workspace: Path
    restrict_writes_to_workspace: bool = False


@dataclass(slots=True)
class ToolResult:
    """Structured result returned to the agent loop and UI."""

    ok: bool
    output: str
    data: dict[str, Any] = field(default_factory=dict)


RiskEvaluator = Callable[[dict[str, Any], ToolContext], RiskLevel]
GuardEvaluator = Callable[[dict[str, Any], ToolContext], str | None]
ToolHandler = Callable[[dict[str, Any], ToolContext], ToolResult]


@dataclass(slots=True)
class ToolSpec:
    """Tool metadata, OpenAI function schema, risk policy, and handler."""

    name: str
    description: str
    category: str
    parameters: dict[str, Any]
    default_risk: RiskLevel
    handler: ToolHandler
    risk_evaluator: RiskEvaluator | None = None
    guard: GuardEvaluator | None = None

    def to_openai_tool(self) -> dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            },
        }

    def evaluate_risk(self, arguments: dict[str, Any], ctx: ToolContext) -> RiskLevel:
        if self.risk_evaluator is not None:
            return self.risk_evaluator(arguments, ctx)
        return self.default_risk

    def check_guard(self, arguments: dict[str, Any], ctx: ToolContext) -> str | None:
        if self.guard is not None:
            return self.guard(arguments, ctx)
        return None
