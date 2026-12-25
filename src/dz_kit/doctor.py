"""Environment diagnostics CLI for the installed Python / AI / Agent toolkit."""

from __future__ import annotations

import importlib
import importlib.metadata
import platform
import shutil
import sys
from pathlib import Path

import typer
from rich.console import Console
from rich.table import Table

app = typer.Typer(help="Проверка установленных Python / AI / Agent инструментов.")
console = Console()

# (category, distribution name, import module, short description)
TOOLS: list[tuple[str, str, str, str]] = [
    (
        "AI / LLM SDK",
        "openai",
        "openai",
        "OpenAI и OpenAI-compatible API (DeepSeek, OpenRouter, Ollama)",
    ),
    ("AI / LLM SDK", "anthropic", "anthropic", "Официальный SDK для Claude"),
    ("AI / LLM SDK", "google-genai", "google.genai", "Официальный SDK для Gemini"),
    ("AI / LLM SDK", "tiktoken", "tiktoken", "Быстрый подсчёт токенов"),
    ("Agents & MCP", "langgraph", "langgraph", "Графы и stateful-воркфлоу для агентов"),
    ("Agents & MCP", "openai-agents", "agents", "OpenAI Agents SDK (tools, handoffs, guardrails)"),
    ("Agents & MCP", "pydantic-ai-slim", "pydantic_ai", "Типобезопасные AI-агенты на Pydantic"),
    ("Agents & MCP", "mcp", "mcp", "Model Context Protocol SDK (серверы и клиенты)"),
    ("API & Data", "pydantic", "pydantic", "Валидация схем и structured outputs"),
    ("API & Data", "pydantic-settings", "pydantic_settings", "Конфигурация из env / .env"),
    ("API & Data", "fastapi", "fastapi", "Веб-фреймворк для API под агентов"),
    ("API & Data", "uvicorn", "uvicorn", "ASGI-сервер"),
    ("API & Data", "httpx", "httpx", "Sync/async HTTP-клиент"),
    ("API & Data", "duckdb", "duckdb", "Встроенная аналитическая БД (SQL, CSV, Parquet)"),
    ("API & Data", "python-dotenv", "dotenv", "Загрузка переменных из .env"),
    ("CLI & UX", "typer", "typer", "Создание CLI на аннотациях типов"),
    ("CLI & UX", "rich", "rich", "Таблицы, markdown, прогресс-бары и traceback в консоли"),
    ("Dev Tools", "ruff", "ruff", "Сверхбыстрый линтер и форматтер"),
    ("Dev Tools", "mypy", "mypy", "Статическая проверка типов"),
    ("Dev Tools", "pytest", "pytest", "Фреймворк для тестирования"),
    ("Dev Tools", "pytest-asyncio", "pytest_asyncio", "Поддержка async-тестов в pytest"),
    ("Dev Tools", "ipython", "IPython", "Интерактивный REPL"),
]


def collect_statuses() -> list[tuple[str, str, str, str, bool]]:
    """Return (category, package, version, description, ok) for each tool."""
    rows: list[tuple[str, str, str, str, bool]] = []
    for category, dist_name, module_name, desc in TOOLS:
        try:
            version = importlib.metadata.version(dist_name)
        except importlib.metadata.PackageNotFoundError:
            rows.append((category, dist_name, "—", desc, False))
            continue

        if dist_name == "ruff":
            bin_ruff = Path(sys.executable).parent / "ruff"
            ok = shutil.which("ruff") is not None or bin_ruff.exists()
        else:
            try:
                importlib.import_module(module_name)
                ok = True
            except Exception:
                ok = False

        rows.append((category, dist_name, version, desc, ok))
    return rows


@app.command()
def check() -> None:
    """Показать таблицу установленных инструментов и статус их импорта."""
    table = Table(
        title=f"dz-kit environment — Python {platform.python_version()}",
        show_lines=False,
    )
    table.add_column("Категория", style="cyan", no_wrap=True)
    table.add_column("Пакет", style="bold")
    table.add_column("Версия", style="green", no_wrap=True)
    table.add_column("Статус", no_wrap=True)
    table.add_column("Назначение")

    rows = collect_statuses()
    ok_count = 0
    for category, dist_name, version, desc, ok in rows:
        if ok:
            ok_count += 1
            status = "[green]OK[/green]"
        else:
            status = "[red]FAIL[/red]"
        table.add_row(category, dist_name, version, status, desc)

    console.print(table)
    console.print(f"\nГотово: [bold]{ok_count}/{len(rows)}[/bold] пакетов проверены успешно.")

    if ok_count != len(rows):
        raise typer.Exit(code=1)


if __name__ == "__main__":
    app()
