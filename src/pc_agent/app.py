"""Desktop & CLI launcher for LM Studio PC Agent."""

from __future__ import annotations

import argparse
import contextlib
import os
import socket
import sys
import threading
import time
import webbrowser
from typing import TextIO

import uvicorn

from pc_agent.config import default_config_dir
from pc_agent.server import create_app


def ensure_std_streams() -> TextIO | None:
    """Guarantee sys.stdout and sys.stderr are valid streams in windowed builds.

    PyInstaller binaries compiled with ``console=False`` start with ``sys.stdout``
    and ``sys.stderr`` set to ``None``, which breaks libraries that call ``.isatty()``.
    """
    if sys.stdout is not None and sys.stderr is not None:
        return None

    log_stream: TextIO
    try:
        log_dir = default_config_dir()
        log_dir.mkdir(parents=True, exist_ok=True)
        log_stream = (log_dir / "app.log").open("a", encoding="utf-8", buffering=1)
    except OSError:
        log_stream = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115

    if sys.stdout is None:
        sys.stdout = log_stream
    if sys.stderr is None:
        sys.stderr = log_stream
    return log_stream


def build_uvicorn_config(
    fastapi_app: object,
    *,
    host: str,
    port: int,
    headless: bool = False,
) -> uvicorn.Config:
    """Create a uvicorn.Config safe for both console and windowed (no-TTY) execution."""
    has_tty_streams = (
        sys.stdout is not None and sys.stderr is not None and not getattr(sys, "frozen", False)
    )
    return uvicorn.Config(
        fastapi_app,  # type: ignore[arg-type]
        host=host,
        port=port,
        log_level="info" if headless else "warning",
        log_config=uvicorn.config.LOGGING_CONFIG if (headless and has_tty_streams) else None,
        access_log=headless and has_tty_streams,
    )


def _find_free_port(host: str, preferred: int) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        try:
            sock.bind((host, preferred))
            return preferred
        except OSError:
            sock.bind((host, 0))
            return int(sock.getsockname()[1])


def _wait_for_server(host: str, port: int, timeout: float = 10.0) -> bool:
    check_host = "127.0.0.1" if host == "0.0.0.0" else host
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.3)
            try:
                sock.connect((check_host, port))
                return True
            except OSError:
                time.sleep(0.1)
    return False


def main() -> None:
    log_stream = ensure_std_streams()
    parser = argparse.ArgumentParser(description="LM Studio PC Agent — локальный AI-агент для ПК.")
    parser.add_argument(
        "--host", default="127.0.0.1", help="Хост сервера (по умолчанию 127.0.0.1)."
    )
    parser.add_argument("--port", type=int, default=8765, help="Порт сервера (по умолчанию 8765).")
    parser.add_argument(
        "--browser",
        action="store_true",
        help="Открыть интерфейс в системном браузере вместо окна WebView.",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Запустить только сервер без автоматического открытия окна/браузера.",
    )
    args = parser.parse_args()

    try:
        port = _find_free_port(args.host, args.port)
        url = f"http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{port}"
        fastapi_app = create_app()
        config = build_uvicorn_config(
            fastapi_app, host=args.host, port=port, headless=args.headless
        )
        server = uvicorn.Server(config)

        if args.headless:
            server.run()
            return

        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()

        _wait_for_server(args.host, port)

        if not args.browser:
            try:
                import webview

                webview.create_window(
                    "LM Studio PC Agent",
                    url=url,
                    width=1260,
                    height=820,
                    min_size=(900, 620),
                )
                webview.start()
                server.should_exit = True
                thread.join(timeout=3)
                return
            except Exception as exc:
                print(f"[lmstudio-agent] WebView fallback to browser: {exc}", file=sys.stderr)

        webbrowser.open(url)
        try:
            while thread.is_alive():
                thread.join(timeout=0.5)
        except KeyboardInterrupt:
            server.should_exit = True
            thread.join(timeout=3)
    finally:
        if log_stream is not None:
            with contextlib.suppress(OSError):
                log_stream.flush()


if __name__ == "__main__":
    main()
