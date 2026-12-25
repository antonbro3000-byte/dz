"""Smoke tests verifying the curated Python / AI / Agent toolkit."""

from __future__ import annotations

from typer.testing import CliRunner

from dz_kit.doctor import TOOLS, app, collect_statuses


def test_all_curated_packages_available() -> None:
    rows = collect_statuses()
    assert len(rows) == len(TOOLS)
    failed = [(pkg, ver) for _, pkg, ver, _, ok in rows if not ok]
    assert not failed, f"Failed packages: {failed}"


def test_doctor_cli_succeeds() -> None:
    runner = CliRunner()
    result = runner.invoke(app)
    assert result.exit_code == 0, result.output
    assert f"{len(TOOLS)}/{len(TOOLS)}" in result.output
