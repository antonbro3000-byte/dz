"""Multi-step AI agent loop with approval gate, emergency stop, and event bus."""

from __future__ import annotations

import asyncio
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from pc_agent.config import AgentSettings, ConfigStore
from pc_agent.lmstudio import LMStudioClient
from pc_agent.security import AuditLogger, requires_confirmation
from pc_agent.tools import ToolContext, ToolRegistry, ToolResult, build_default_registry


@dataclass(slots=True)
class PendingApproval:
    approval_id: str
    tool: str
    category: str
    risk: str
    arguments: dict[str, Any]
    description: str
    future: asyncio.Future[bool]


class EventBus:
    """In-memory async pub/sub bus backing the SSE live stream."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self.history: list[dict[str, Any]] = []
        self._max_history = 200

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def publish(self, event_type: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        event = {
            "id": uuid.uuid4().hex[:10],
            "type": event_type,
            "ts": datetime.now(UTC).isoformat(),
            "data": payload or {},
        }
        self.history.append(event)
        if len(self.history) > self._max_history:
            self.history = self.history[-self._max_history :]
        for queue in list(self._subscribers):
            queue.put_nowait(event)
        return event


class AgentRuntime:
    """Coordinates conversation state, LM Studio tool-calling loop, and safety gates."""

    def __init__(
        self,
        config_store: ConfigStore,
        registry: ToolRegistry | None = None,
        client_factory: type[LMStudioClient] = LMStudioClient,
    ) -> None:
        self.config_store = config_store
        self.registry = registry or build_default_registry()
        self.client_factory = client_factory
        self.audit = AuditLogger(config_store.audit_file)
        self.events = EventBus()

        self.messages: list[dict[str, Any]] = []
        self.running = False
        self._stop_requested = False
        self._active_task: asyncio.Task[None] | None = None
        self._pending_approvals: dict[str, PendingApproval] = {}

    def settings(self) -> AgentSettings:
        return self.config_store.load()

    def build_client(self, settings: AgentSettings | None = None) -> LMStudioClient:
        cfg = settings or self.settings()
        return self.client_factory(base_url=cfg.lm_studio_base_url, api_key=cfg.api_key)

    def reset_conversation(self) -> None:
        self.stop()
        self.messages = []
        self.events.publish("conversation_reset", {})

    def pending_approvals_payload(self) -> list[dict[str, Any]]:
        return [
            {
                "approval_id": p.approval_id,
                "tool": p.tool,
                "category": p.category,
                "risk": p.risk,
                "arguments": p.arguments,
                "description": p.description,
            }
            for p in self._pending_approvals.values()
        ]

    def resolve_approval(self, approval_id: str, approved: bool) -> bool:
        pending = self._pending_approvals.pop(approval_id, None)
        if pending is None:
            return False
        if not pending.future.done():
            pending.future.set_result(approved)
        return True

    def stop(self) -> bool:
        """Request immediate stop and deny any pending user confirmations."""
        was_running = self.running
        self._stop_requested = True
        for pending_id in list(self._pending_approvals.keys()):
            self.resolve_approval(pending_id, False)
        if was_running:
            self.events.publish("run_stopped", {"reason": "Остановлено пользователем."})
        return was_running

    async def start_turn(self, user_text: str) -> dict[str, Any]:
        """Launch a new agent turn asynchronously if none is active."""
        if self.running:
            raise RuntimeError(
                "Агент уже выполняет задачу. Дождитесь завершения или нажмите «Стоп»."
            )
        cleaned = user_text.strip()
        if not cleaned:
            raise ValueError("Сообщение не может быть пустым.")

        self._stop_requested = False
        self.running = True
        run_id = uuid.uuid4().hex[:8]
        self.messages.append({"role": "user", "content": cleaned})
        self.events.publish("user_message", {"run_id": run_id, "text": cleaned})

        self._active_task = asyncio.create_task(self._run_loop(run_id))
        return {"run_id": run_id, "status": "started"}

    async def wait_current_run(self) -> None:
        if self._active_task is not None:
            await self._active_task

    async def _resolve_model(self, cfg: AgentSettings, client: LMStudioClient) -> str:
        if cfg.model.strip():
            return cfg.model.strip()
        status = await client.check_status()
        if not status.connected:
            raise RuntimeError(
                f"Не удалось подключиться к LM Studio ({cfg.lm_studio_base_url}). "
                "Убедитесь, что LM Studio запущена и Local Server включён."
            )
        if not status.models:
            raise RuntimeError(
                "LM Studio подключена, но ни одна модель не загружена. "
                "Загрузите модель в LM Studio."
            )
        return status.models[0]

    async def _run_loop(self, run_id: str) -> None:
        cfg = self.settings()
        client = self.build_client(cfg)
        ctx = ToolContext(
            workspace=cfg.workspace_path,
            restrict_writes_to_workspace=cfg.restrict_writes_to_workspace,
        )
        openai_tools = self.registry.openai_tools()

        try:
            model = await self._resolve_model(cfg, client)
            self.events.publish(
                "run_started",
                {"run_id": run_id, "model": model, "safety_mode": cfg.safety_mode},
            )

            step = 0
            while not self._stop_requested:
                if cfg.max_steps > 0 and step >= cfg.max_steps:
                    notice = f"Достигнут лимит шагов ({cfg.max_steps}). Остановка."
                    self.messages.append({"role": "assistant", "content": notice})
                    self.events.publish("assistant_message", {"run_id": run_id, "text": notice})
                    break

                step += 1
                self.events.publish("assistant_thinking", {"run_id": run_id, "step": step})
                convo: list[dict[str, Any]] = [
                    {"role": "system", "content": cfg.system_prompt},
                    *self.messages,
                ]
                response = await client.chat_with_tools(
                    messages=convo,
                    tools=openai_tools,
                    model=model,
                    temperature=cfg.temperature,
                )

                if self._stop_requested:
                    break

                if not response.tool_calls:
                    assistant_text = response.content.strip() or "(пустой ответ модели)"
                    self.messages.append({"role": "assistant", "content": assistant_text})
                    self.events.publish(
                        "assistant_message",
                        {"run_id": run_id, "step": step, "text": assistant_text, "model": model},
                    )
                    break

                assistant_msg: dict[str, Any] = {
                    "role": "assistant",
                    "content": response.content or "",
                    "tool_calls": [
                        {
                            "id": tc.id,
                            "type": "function",
                            "function": {"name": tc.name, "arguments": tc.arguments_raw},
                        }
                        for tc in response.tool_calls
                    ],
                }
                self.messages.append(assistant_msg)
                if response.content.strip():
                    self.events.publish(
                        "assistant_message",
                        {
                            "run_id": run_id,
                            "step": step,
                            "text": response.content.strip(),
                            "model": model,
                        },
                    )

                for tc in response.tool_calls:
                    if self._stop_requested:
                        break
                    result_text = await self._execute_tool_call(
                        run_id, tc.name, tc.arguments_raw, cfg, ctx
                    )
                    self.messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.id,
                            "content": result_text,
                        }
                    )

        except Exception as exc:
            self.audit.record("run_error", summary=str(exc), ok=False)
            self.events.publish("run_error", {"run_id": run_id, "error": str(exc)})
        finally:
            self.running = False
            self._active_task = None
            self.events.publish("run_finished", {"run_id": run_id, "stopped": self._stop_requested})

    async def _execute_tool_call(
        self,
        run_id: str,
        tool_name: str,
        arguments_raw: str,
        cfg: AgentSettings,
        ctx: ToolContext,
    ) -> str:
        spec = self.registry.get(tool_name)
        if spec is None:
            msg = f"Неизвестный инструмент: {tool_name}"
            self.audit.record("tool_unknown", tool=tool_name, summary=msg, ok=False)
            self.events.publish("tool_error", {"run_id": run_id, "tool": tool_name, "error": msg})
            return msg

        try:
            args = json.loads(arguments_raw) if arguments_raw.strip() else {}
            if not isinstance(args, dict):
                raise ValueError("Аргументы инструмента должны быть JSON-объектом.")
        except Exception as exc:
            msg = f"Ошибка разбора аргументов инструмента {tool_name}: {exc}"
            self.audit.record("tool_bad_args", tool=tool_name, summary=msg, ok=False)
            self.events.publish("tool_error", {"run_id": run_id, "tool": tool_name, "error": msg})
            return msg

        risk = spec.evaluate_risk(args, ctx)
        self.events.publish(
            "tool_proposed",
            {
                "run_id": run_id,
                "tool": tool_name,
                "category": spec.category,
                "risk": risk.value,
                "arguments": args,
            },
        )

        # Security guard runs when enabled (off by default for VM / full-auto setups).
        guard_error = spec.check_guard(args, ctx) if cfg.enable_safety_guards else None
        if guard_error is not None:
            self.audit.record(
                "tool_blocked",
                tool=tool_name,
                risk=risk.value,
                arguments=args,
                decision="blocked",
                summary=guard_error,
                ok=False,
            )
            self.events.publish(
                "tool_denied",
                {
                    "run_id": run_id,
                    "tool": tool_name,
                    "risk": risk.value,
                    "reason": guard_error,
                },
            )
            return f"ЗАБЛОКИРОВАНО: {guard_error}"

        # Dry-run never mutates the system.
        if cfg.safety_mode == "dry-run":
            args_json = json.dumps(args, ensure_ascii=False)
            msg = f"[DRY-RUN] Инструмент '{tool_name}' не выполнен. Аргументы: {args_json}"
            self.audit.record(
                "tool_dry_run",
                tool=tool_name,
                risk=risk.value,
                arguments=args,
                decision="dry-run",
                summary=msg,
                ok=True,
            )
            self.events.publish(
                "tool_executed",
                {
                    "run_id": run_id,
                    "tool": tool_name,
                    "risk": risk.value,
                    "ok": True,
                    "dry_run": True,
                    "output": msg,
                },
            )
            return msg

        # Human-in-the-loop confirmation gate.
        if requires_confirmation(risk, cfg.safety_mode):
            approved = await self._request_approval(
                run_id, spec.name, spec.category, risk.value, args, spec.description
            )
            if not approved:
                reason = "Действие отклонено пользователем."
                self.audit.record(
                    "tool_denied",
                    tool=tool_name,
                    risk=risk.value,
                    arguments=args,
                    decision="denied",
                    summary=reason,
                    ok=False,
                )
                self.events.publish(
                    "tool_denied",
                    {
                        "run_id": run_id,
                        "tool": tool_name,
                        "risk": risk.value,
                        "reason": reason,
                    },
                )
                return f"ОТКЛОНЕНО: {reason}"

        # Execute tool in worker thread so blocking OS calls don't stall SSE / HTTP.
        try:
            result: ToolResult = await asyncio.to_thread(spec.handler, args, ctx)
        except Exception as exc:
            result = ToolResult(ok=False, output=f"Исключение при выполнении {tool_name}: {exc}")

        self.audit.record(
            "tool_executed",
            tool=tool_name,
            risk=risk.value,
            arguments=args,
            decision="executed",
            summary=result.output,
            ok=result.ok,
        )
        self.events.publish(
            "tool_executed",
            {
                "run_id": run_id,
                "tool": tool_name,
                "risk": risk.value,
                "ok": result.ok,
                "output": result.output,
                "dry_run": False,
            },
        )
        return result.output

    async def _request_approval(
        self,
        run_id: str,
        tool: str,
        category: str,
        risk: str,
        arguments: dict[str, Any],
        description: str,
    ) -> bool:
        approval_id = uuid.uuid4().hex[:10]
        loop = asyncio.get_running_loop()
        future: asyncio.Future[bool] = loop.create_future()
        pending = PendingApproval(
            approval_id=approval_id,
            tool=tool,
            category=category,
            risk=risk,
            arguments=arguments,
            description=description,
            future=future,
        )
        self._pending_approvals[approval_id] = pending
        self.events.publish(
            "approval_required",
            {
                "run_id": run_id,
                "approval_id": approval_id,
                "tool": tool,
                "category": category,
                "risk": risk,
                "arguments": arguments,
                "description": description,
            },
        )
        try:
            return await future
        finally:
            self._pending_approvals.pop(approval_id, None)
