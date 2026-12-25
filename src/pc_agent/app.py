"""Desktop & CLI launcher for LM Studio PC Agent."""

from __future__ import annotations

import argparse
import socket
import threading
import time
import webbrowser

import uvicorn

from pc_agent.server import create_app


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

    port = _find_free_port(args.host, args.port)
    url = f"http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{port}"
    fastapi_app = create_app()

    if args.headless:
        uvicorn.run(fastapi_app, host=args.host, port=port, log_level="info")
        return

    config = uvicorn.Config(fastapi_app, host=args.host, port=port, log_level="warning")
    server = uvicorn.Server(config)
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
        except Exception:
            pass

    webbrowser.open(url)
    try:
        while thread.is_alive():
            thread.join(timeout=0.5)
    except KeyboardInterrupt:
        server.should_exit = True
        thread.join(timeout=3)


if __name__ == "__main__":
    main()
