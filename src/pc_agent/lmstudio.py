"""OpenAI-compatible client adapter for LM Studio."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx
from openai import AsyncOpenAI


@dataclass(slots=True)
class ToolCallRequest:
    id: str
    name: str
    arguments_raw: str


@dataclass(slots=True)
class LLMResponse:
    content: str
    tool_calls: list[ToolCallRequest]
    model: str
    finish_reason: str | None = None


@dataclass(slots=True)
class LMStudioStatus:
    connected: bool
    base_url: str
    models: list[str]
    error: str | None = None


class LMStudioClient:
    """Thin async wrapper over LM Studio's OpenAI-compatible HTTP API."""

    def __init__(
        self,
        base_url: str,
        api_key: str = "lm-studio",
        timeout: float | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key or "lm-studio"
        self.timeout = timeout

    def _build_client(self) -> AsyncOpenAI:
        return AsyncOpenAI(
            base_url=self.base_url,
            api_key=self.api_key,
            timeout=self.timeout,
            max_retries=1,
        )

    async def check_status(self) -> LMStudioStatus:
        """Probe /models endpoint with a short timeout to report LM Studio health."""
        url = f"{self.base_url}/models"
        try:
            async with httpx.AsyncClient(timeout=3.0) as http:
                resp = await http.get(url, headers={"Authorization": f"Bearer {self.api_key}"})
                resp.raise_for_status()
                payload = resp.json()
            data = payload.get("data", []) if isinstance(payload, dict) else []
            models = [str(item["id"]) for item in data if isinstance(item, dict) and "id" in item]
            return LMStudioStatus(connected=True, base_url=self.base_url, models=models)
        except Exception as exc:
            return LMStudioStatus(
                connected=False,
                base_url=self.base_url,
                models=[],
                error=str(exc),
            )

    async def chat_with_tools(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        model: str,
        temperature: float = 0.2,
    ) -> LLMResponse:
        """Call LM Studio chat completions with OpenAI tool definitions."""
        client = self._build_client()
        try:
            kwargs: dict[str, Any] = {
                "model": model,
                "messages": messages,
                "temperature": temperature,
            }
            if tools:
                kwargs["tools"] = tools
                kwargs["tool_choice"] = "auto"
            response = await client.chat.completions.create(**kwargs)
        finally:
            await client.close()

        choice = response.choices[0]
        msg = choice.message
        content = msg.content or ""
        calls: list[ToolCallRequest] = []
        for tc in msg.tool_calls or []:
            fn = getattr(tc, "function", None)
            if fn is None:
                continue
            calls.append(
                ToolCallRequest(
                    id=tc.id,
                    name=fn.name,
                    arguments_raw=fn.arguments or "{}",
                )
            )
        return LLMResponse(
            content=content,
            tool_calls=calls,
            model=response.model or model,
            finish_reason=choice.finish_reason,
        )
