"""Regression tests for windowed (PyInstaller console=False) launcher startup."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi import FastAPI

from pc_agent import app as launcher


def test_build_uvicorn_config_disables_log_config_when_windowed(monkeypatch) -> None:
    app = FastAPI()
    monkeypatch.setattr(sys, "stdout", None)
    monkeypatch.setattr(sys, "stderr", None)

    cfg = launcher.build_uvicorn_config(app, host="127.0.0.1", port=8765, headless=False)
    assert cfg.log_config is None
    assert cfg.access_log is False
    # Must not raise AttributeError: 'NoneType' object has no attribute 'isatty'
    cfg.configure_logging()


def test_ensure_std_streams_redirects_none_streams(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(launcher, "default_config_dir", lambda: tmp_path)
    monkeypatch.setattr(sys, "stdout", None)
    monkeypatch.setattr(sys, "stderr", None)

    stream = launcher.ensure_std_streams()
    try:
        assert stream is not None
        assert sys.stdout is not None
        assert sys.stderr is not None
        assert hasattr(sys.stdout, "isatty")
        assert sys.stdout.isatty() is False
        print("hello windowed log")
        stream.flush()
    finally:
        if stream is not None:
            stream.close()

    assert "hello windowed log" in (tmp_path / "app.log").read_text(encoding="utf-8")
