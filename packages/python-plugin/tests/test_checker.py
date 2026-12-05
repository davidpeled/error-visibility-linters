from __future__ import annotations

import ast
from pathlib import Path

import pytest

from flake8_error_visibility.checker import check_tree, selected
from flake8_error_visibility.plugin import ErrorVisibilityChecker
from tests.conftest import Project

SWALLOWED = "try:\n    run()\nexcept ValueError:\n    pass\n"


@pytest.mark.parametrize(
    ("code", "select", "ignore", "expected"),
    [
        ("ERV003", [], [], True),
        ("ERV003", ["ERV"], [], True),
        ("ERV003", ["ERV004"], [], False),
        ("ERV003", [], ["ERV003"], False),
        ("ERV003", ["ERV003"], ["ERV"], True),
        ("ERV003", ["ERV"], ["ERV00"], False),
    ],
)
def test_selected(code: str, select: list[str], ignore: list[str], expected: bool) -> None:
    assert selected(code, select, ignore) is expected


def test_check_tree_selection(project: Project) -> None:
    path = project.write("src/app/module.py", SWALLOWED)
    tree = ast.parse(SWALLOWED)
    assert [p.code for p in check_tree(path, tree)] == ["ERV001"]
    assert check_tree(path, tree, ignore=["ERV001"]) == []
    assert check_tree(path, tree, select=["ERV002"]) == []


def test_flake8_checker(project: Project) -> None:
    path = project.write("src/app/module.py", SWALLOWED)
    results = list(ErrorVisibilityChecker(ast.parse(SWALLOWED), str(path)).run())
    assert len(results) == 1
    line, col, text, kind = results[0]
    assert (line, col, kind) == (3, 0, ErrorVisibilityChecker)
    assert text.startswith("ERV001 ")
    assert list(ErrorVisibilityChecker(ast.parse(SWALLOWED), "stdin").run()) == []


def test_flake8_end_to_end(project: Project, monkeypatch: pytest.MonkeyPatch) -> None:
    from flake8.main.cli import main as flake8_main

    project.write(
        "src/app/module.py", "try:\n    run()\nexcept ValueError:  # noqa: E501\n    pass\n"
    )
    monkeypatch.chdir(project.root)
    assert flake8_main(["--select", "ERV", "src"]) == 1
    project.write(
        "src/app/module.py", "try:\n    run()\nexcept ValueError:  # noqa: ERV001\n    pass\n"
    )
    assert flake8_main(["--select", "ERV", "src"]) == 0


def test_path_is_resolved(project: Project, monkeypatch: pytest.MonkeyPatch) -> None:
    project.write("src/app/module.py", SWALLOWED)
    monkeypatch.chdir(project.root)
    relative = Path("src/app/module.py")
    assert [p.code for p in check_tree(relative, ast.parse(SWALLOWED))] == ["ERV001"]
