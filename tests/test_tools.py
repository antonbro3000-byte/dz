"""Tests for PC Agent filesystem and system tools."""

from __future__ import annotations

from pathlib import Path

from pc_agent.security import RiskLevel
from pc_agent.tools import ToolContext, build_default_registry


def test_filesystem_tools_crud_and_guards(tmp_path: Path) -> None:
    reg = build_default_registry()
    ctx = ToolContext(workspace=tmp_path, restrict_writes_to_workspace=True)

    write_tool = reg.get("write_file")
    read_tool = reg.get("read_file")
    list_tool = reg.get("list_directory")
    search_tool = reg.get("search_files")
    delete_tool = reg.get("delete_path")
    assert write_tool and read_tool and list_tool and search_tool and delete_tool

    # Inside workspace -> MEDIUM risk, allowed
    assert write_tool.evaluate_risk({"path": "sub/hello.txt"}, ctx) == RiskLevel.MEDIUM
    assert write_tool.check_guard({"path": "sub/hello.txt"}, ctx) is None
    res = write_tool.handler({"path": "sub/hello.txt", "content": "Привет, LM Studio!"}, ctx)
    assert res.ok

    # Outside workspace -> HIGH risk and blocked when restricted
    outside = str(tmp_path.parent / "escape.txt")
    assert write_tool.evaluate_risk({"path": outside}, ctx) == RiskLevel.HIGH
    assert write_tool.check_guard({"path": outside}, ctx) is not None

    # Read, list, search
    read_res = read_tool.handler({"path": "sub/hello.txt"}, ctx)
    assert read_res.ok and "Привет, LM Studio!" in read_res.output

    list_res = list_tool.handler({}, ctx)
    assert list_res.ok and "sub" in list_res.output

    search_res = search_tool.handler({"pattern": "*.txt"}, ctx)
    assert search_res.ok and "hello.txt" in search_res.output

    # Delete workspace root blocked
    assert delete_tool.check_guard({"path": str(tmp_path)}, ctx) is not None
    # Delete file inside workspace allowed
    del_res = delete_tool.handler({"path": "sub/hello.txt"}, ctx)
    assert del_res.ok and not (tmp_path / "sub" / "hello.txt").exists()


def test_system_info_and_command_guard(tmp_path: Path) -> None:
    reg = build_default_registry()
    ctx = ToolContext(workspace=tmp_path)

    info_tool = reg.get("get_system_info")
    cmd_tool = reg.get("run_command")
    assert info_tool and cmd_tool

    info_res = info_tool.handler({}, ctx)
    assert info_res.ok and "RAM:" in info_res.output

    assert cmd_tool.check_guard({"command": "format C:"}, ctx) is not None
    assert cmd_tool.check_guard({"command": "echo safe"}, ctx) is None
    run_res = cmd_tool.handler({"command": "echo safe_output"}, ctx)
    assert run_res.ok and "safe_output" in run_res.output
