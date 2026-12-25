"""Tests for FastAPI server endpoints and bundled UI."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from pc_agent.agent import AgentRuntime
from pc_agent.config import ConfigStore
from pc_agent.lmstudio import LMStudioClient, LMStudioStatus
from pc_agent.server import create_app


class OfflineFakeClient(LMStudioClient):
    async def check_status(self) -> LMStudioStatus:
        return LMStudioStatus(connected=False, base_url=self.base_url, models=[], error="offline")


def test_server_endpoints_and_ui(tmp_path: Path) -> None:
    store = ConfigStore(config_dir=tmp_path / "cfg")
    runtime = AgentRuntime(store, client_factory=OfflineFakeClient)
    app = create_app(runtime=runtime)
    client = TestClient(app)

    home = client.get("/")
    assert home.status_code == 200
    assert "LM Studio PC Agent" in home.text

    status = client.get("/api/status")
    assert status.status_code == 200
    body = status.json()
    assert body["lm_studio"]["connected"] is False
    assert body["safety_mode"] == "full-auto"
    assert body["enable_safety_guards"] is False
    assert body["max_steps"] == 0

    tools = client.get("/api/tools")
    assert tools.status_code == 200
    tool_names = {t["name"] for t in tools.json()["tools"]}
    assert {
        "read_file",
        "write_file",
        "run_command",
        "get_system_info",
        "take_screenshot",
    } <= tool_names

    upd = client.put("/api/settings", json={"safety_mode": "dry-run", "max_steps": 8})
    assert upd.status_code == 200
    assert upd.json()["safety_mode"] == "dry-run"
    assert upd.json()["max_steps"] == 8

    audit = client.get("/api/audit")
    assert audit.status_code == 200
    assert "entries" in audit.json()
