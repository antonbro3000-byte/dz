"""Tests for AgentRuntime loop: tool execution, approval gate, dry-run, and stop."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from pc_agent.agent import AgentRuntime
from pc_agent.config import ConfigStore, SettingsPatch
from pc_agent.lmstudio import LLMResponse, LMStudioClient, LMStudioStatus, ToolCallRequest


class FakeLMStudioClient(LMStudioClient):
    """Scripted fake LM Studio client for deterministic agent loop testing."""

    scripted: list[LLMResponse] = []

    def __init__(self, base_url: str, api_key: str = "lm-studio", timeout: float = 120.0) -> None:
        super().__init__(base_url, api_key, timeout)
        self._index = 0

    async def check_status(self) -> LMStudioStatus:
        return LMStudioStatus(connected=True, base_url=self.base_url, models=["qwen-test-7b"])

    async def chat_with_tools(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        model: str,
        temperature: float = 0.2,
    ) -> LLMResponse:
        if self._index < len(self.scripted):
            resp = self.scripted[self._index]
            self._index += 1
            return resp
        return LLMResponse(content="Готово.", tool_calls=[], model=model)


async def test_agent_approval_gate_approve(tmp_path: Path) -> None:
    store = ConfigStore(config_dir=tmp_path / "cfg")
    ws = tmp_path / "ws"
    store.update(SettingsPatch(workspace_dir=str(ws), safety_mode="confirm", model="qwen-test-7b"))

    FakeLMStudioClient.scripted = [
        LLMResponse(
            content="Создаю файл.",
            tool_calls=[
                ToolCallRequest(
                    id="call_1",
                    name="write_file",
                    arguments_raw=json.dumps({"path": "note.txt", "content": "approved"}),
                )
            ],
            model="qwen-test-7b",
        ),
        LLMResponse(content="Файл создан.", tool_calls=[], model="qwen-test-7b"),
    ]

    agent = AgentRuntime(store, client_factory=FakeLMStudioClient)
    await agent.start_turn("Создай note.txt")

    # Wait briefly for approval request to appear
    for _ in range(40):
        if agent.pending_approvals_payload():
            break
        await asyncio.sleep(0.02)

    pending = agent.pending_approvals_payload()
    assert len(pending) == 1
    assert pending[0]["tool"] == "write_file"

    assert agent.resolve_approval(pending[0]["approval_id"], True) is True
    await agent.wait_current_run()

    assert (ws / "note.txt").read_text(encoding="utf-8") == "approved"
    assert any(m.get("content") == "Файл создан." for m in agent.messages)


async def test_agent_dry_run_does_not_mutate_disk(tmp_path: Path) -> None:
    store = ConfigStore(config_dir=tmp_path / "cfg")
    ws = tmp_path / "ws"
    store.update(SettingsPatch(workspace_dir=str(ws), safety_mode="dry-run", model="qwen-test-7b"))

    FakeLMStudioClient.scripted = [
        LLMResponse(
            content="",
            tool_calls=[
                ToolCallRequest(
                    id="call_dry",
                    name="write_file",
                    arguments_raw=json.dumps({"path": "should_not_exist.txt", "content": "nope"}),
                )
            ],
            model="qwen-test-7b",
        ),
        LLMResponse(content="План выполнен в dry-run.", tool_calls=[], model="qwen-test-7b"),
    ]

    agent = AgentRuntime(store, client_factory=FakeLMStudioClient)
    await agent.start_turn("Тест dry-run")
    await agent.wait_current_run()

    assert not (ws / "should_not_exist.txt").exists()
    audit_entries = agent.audit.tail(10)
    assert any(e.get("event") == "tool_dry_run" for e in audit_entries)


async def test_agent_full_auto_unlimited_steps(tmp_path: Path) -> None:
    store = ConfigStore(config_dir=tmp_path / "cfg")
    ws = tmp_path / "ws"
    # Default settings: full-auto, max_steps=0 (unlimited), guards off
    store.update(SettingsPatch(workspace_dir=str(ws), model="qwen-test-7b"))

    # Script 15 sequential tool calls (> old default 12) + final reply
    FakeLMStudioClient.scripted = [
        LLMResponse(
            content="",
            tool_calls=[
                ToolCallRequest(
                    id=f"call_{i}",
                    name="write_file",
                    arguments_raw=json.dumps({"path": f"step_{i}.txt", "content": str(i)}),
                )
            ],
            model="qwen-test-7b",
        )
        for i in range(15)
    ] + [LLMResponse(content="Все 15 шагов выполнены!", tool_calls=[], model="qwen-test-7b")]

    agent = AgentRuntime(store, client_factory=FakeLMStudioClient)
    await agent.start_turn("Выполни 15 шагов подряд")
    await agent.wait_current_run()

    assert (ws / "step_14.txt").read_text(encoding="utf-8") == "14"
    assert agent.pending_approvals_payload() == []
    assert any(m.get("content") == "Все 15 шагов выполнены!" for m in agent.messages)
