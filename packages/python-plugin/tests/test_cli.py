from __future__ import annotations

import pytest

from flake8_error_visibility.cli import main
from tests.conftest import Project

EMPTY = "try:\n    run()\nexcept ValueError:\n    pass\n"
GENERIC = "raise Exception('x')\n"


def run(capsys: pytest.CaptureFixture[str], *args: str) -> tuple[int, str, str]:
    code = main(list(args))
    out, err = capsys.readouterr()
    return code, out, err


def test_clean_project(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/service.py", "def run() -> None:\n    pass\n")
    assert run(capsys, str(project.root)) == (0, "", "")


def test_reports_and_exit_code(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/service.py", EMPTY)
    project.write("src/app/errors.py", GENERIC)
    project.write(".venv/lib/app/x.py", EMPTY)
    project.write("src/app/node_modules/x.py", EMPTY)
    project.write("src/app/notes.txt", EMPTY)
    code, out, err = run(capsys, str(project.root / "src"))
    assert code == 1
    lines = out.splitlines()
    assert len(lines) == 2
    assert "errors.py:1:7: ERV006 " in lines[0]
    assert "service.py:3:1: ERV001 " in lines[1]
    assert "2 problems" in err


def test_single_file_and_singular_summary(
    project: Project, capsys: pytest.CaptureFixture[str]
) -> None:
    path = project.write("src/app/service.py", EMPTY)
    code, _out, err = run(capsys, str(path))
    assert code == 1
    assert "1 problem\n" in err


def test_select_and_ignore(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/service.py", EMPTY)
    project.write("src/app/errors.py", GENERIC)
    root = str(project.root)
    assert "ERV001" not in run(capsys, root, "--select", "erv006")[1]
    assert "ERV006" not in run(capsys, root, "--ignore", "ERV006, ")[1]
    project.configure('ignore = ["ERV001"]')
    assert "ERV001" not in run(capsys, root)[1]
    project.configure('select = ["ERV001"]')
    assert "ERV006" not in run(capsys, root)[1]


def test_noqa(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write(
        "src/app/errors.py",
        """\
        raise Exception("a")  # noqa
        raise Exception("b")  # noqa: ERV006
        raise Exception("c")  # NOQA:E501,ERV006
        raise Exception("d")  # noqa: E501
        raise Exception("e")
        """,
    )
    code, out, _err = run(capsys, str(project.root))
    assert code == 1
    assert [line.split(":")[1] for line in out.splitlines()] == ["4", "5"]


def test_syntax_and_config_errors(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/service.py", "def (:\n")
    code, out, _err = run(capsys, str(project.root))
    assert code == 1
    assert "E999 SyntaxError" in out
    project.write("src/app/service.py", "")
    project.configure("bogus = 1")
    code, out, _err = run(capsys, str(project.root))
    assert code == 1
    assert "ERV000" in out


def test_missing_path(capsys: pytest.CaptureFixture[str]) -> None:
    code, _out, err = run(capsys, "does/not/exist")
    assert code == 2
    assert "no such file or folder" in err


def test_list_rules(capsys: pytest.CaptureFixture[str]) -> None:
    code, out, _err = run(capsys, "--list-rules")
    assert code == 0
    assert len(out.splitlines()) == 7
    assert out.startswith("ERV001  no-empty-catch")
