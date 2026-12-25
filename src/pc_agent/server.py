"""FastAPI backend serving REST endpoints, SSE event stream, and bundled desktop UI."""

from __future__ import annotations

import asyncio
import json
import sys
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from pc_agent import __version__
from pc_agent.agent import AgentRuntime
from pc_agent.config import ConfigStore, SettingsPatch
from pc_agent.tools import desktop_capabilities


def resolve_static_dir() -> Path:
    """Resolve static UI folder both from source tree and PyInstaller bundle."""
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        bundled = Path(meipass) / "pc_agent" / "static"
        if bundled.exists():
            return bundled
    return Path(__file__).resolve().parent / "static"


class ChatRequest(BaseModel):
    message: str


class ApprovalDecision(BaseModel):
    decision: Literal["approve", "deny"]


def create_app(runtime: AgentRuntime | None = None) -> FastAPI:
    agent = runtime or AgentRuntime(ConfigStore())
    static_dir = resolve_static_dir()

    app = FastAPI(title="LM Studio PC Agent", version=__version__)
    app.state.agent = agent

    @app.get("/api/status")
    async def get_status() -> dict[str, Any]:
        cfg = agent.settings()
        lm_status = await agent.build_client(cfg).check_status()
        return {
            "version": __version__,
            "running": agent.running,
            "platform": sys.platform,
            "workspace_dir": str(cfg.workspace_path),
            "safety_mode": cfg.safety_mode,
            "enable_safety_guards": cfg.enable_safety_guards,
            "max_steps": cfg.max_steps,
            "selected_model": cfg.model,
            "capabilities": desktop_capabilities(),
            "lm_studio": {
                "connected": lm_status.connected,
                "base_url": lm_status.base_url,
                "models": lm_status.models,
                "error": lm_status.error,
            },
            "pending_approvals": agent.pending_approvals_payload(),
        }

    @app.get("/api/models")
    async def list_models() -> dict[str, Any]:
        cfg = agent.settings()
        status = await agent.build_client(cfg).check_status()
        return {
            "connected": status.connected,
            "models": status.models,
            "error": status.error,
        }

    @app.get("/api/settings")
    async def get_settings() -> dict[str, Any]:
        return agent.settings().model_dump()

    @app.put("/api/settings")
    async def update_settings(patch: SettingsPatch) -> dict[str, Any]:
        updated = agent.config_store.update(patch)
        agent.events.publish("settings_updated", {"safety_mode": updated.safety_mode})
        return updated.model_dump()

    @app.get("/api/tools")
    async def list_tools() -> dict[str, Any]:
        return {"tools": agent.registry.catalog()}

    @app.get("/api/audit")
    async def get_audit(limit: int = 100) -> dict[str, Any]:
        bounded = max(1, min(limit, 500))
        return {"entries": agent.audit.tail(limit=bounded)}

    @app.post("/api/chat")
    async def send_chat(body: ChatRequest) -> dict[str, Any]:
        try:
            return await agent.start_turn(body.message)
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/stop")
    async def stop_run() -> dict[str, Any]:
        stopped = agent.stop()
        return {"stopped": stopped}

    @app.post("/api/reset")
    async def reset_chat() -> dict[str, Any]:
        agent.reset_conversation()
        return {"ok": True}

    @app.post("/api/approvals/{approval_id}")
    async def decide_approval(approval_id: str, body: ApprovalDecision) -> dict[str, Any]:
        approved = body.decision == "approve"
        found = agent.resolve_approval(approval_id, approved)
        if not found:
            raise HTTPException(
                status_code=404, detail="Запрос подтверждения не найден или устарел."
            )
        return {"ok": True, "decision": body.decision}

    @app.get("/api/events")
    async def stream_events() -> StreamingResponse:
        async def event_generator() -> AsyncIterator[str]:
            queue = agent.events.subscribe()
            try:
                # Replay recent session events on reconnect so UI stays consistent.
                for item in agent.events.history[-80:]:
                    yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"
                while True:
                    try:
                        event = await asyncio.wait_for(queue.get(), timeout=15.0)
                        yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
                    except TimeoutError:
                        yield ": keepalive\n\n"
            finally:
                agent.events.unsubscribe(queue)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    if static_dir.exists():
        app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

        @app.get("/")
        async def index() -> FileResponse:
            return FileResponse(str(static_dir / "index.html"))

    return app


app = create_app()
