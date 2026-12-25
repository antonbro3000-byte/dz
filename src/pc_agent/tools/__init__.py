"""Tool registry aggregating filesystem, system, and desktop PC control tools."""

from __future__ import annotations

from typing import Any

from pc_agent.tools.base import ToolContext, ToolResult, ToolSpec
from pc_agent.tools.desktop import build_desktop_tools, desktop_capabilities
from pc_agent.tools.filesystem import build_filesystem_tools
from pc_agent.tools.system import build_system_tools


class ToolRegistry:
    """Stores all registered tools and exposes OpenAI JSON schemas."""

    def __init__(self, specs: list[ToolSpec]) -> None:
        self._specs: dict[str, ToolSpec] = {spec.name: spec for spec in specs}

    def get(self, name: str) -> ToolSpec | None:
        return self._specs.get(name)

    def list_specs(self) -> list[ToolSpec]:
        return list(self._specs.values())

    def openai_tools(self) -> list[dict[str, Any]]:
        return [spec.to_openai_tool() for spec in self._specs.values()]

    def catalog(self) -> list[dict[str, str]]:
        return [
            {
                "name": spec.name,
                "category": spec.category,
                "risk": spec.default_risk.value,
                "description": spec.description,
            }
            for spec in self._specs.values()
        ]


def build_default_registry() -> ToolRegistry:
    specs: list[ToolSpec] = []
    specs.extend(build_filesystem_tools())
    specs.extend(build_system_tools())
    specs.extend(build_desktop_tools())
    return ToolRegistry(specs)


__all__ = [
    "ToolContext",
    "ToolRegistry",
    "ToolResult",
    "ToolSpec",
    "build_default_registry",
    "desktop_capabilities",
]
