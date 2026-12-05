from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV006"


@pytest.mark.parametrize(
    "statement",
    [
        "raise Exception('order not found')",
        "raise Exception",
        "raise BaseException('x')",
        "raise builtins.Exception('x')",
    ],
)
def test_reports_a_generic_exception(project: Project, statement: str) -> None:
    assert project.lines(statement + "\n", CODE) == [1]


@pytest.mark.parametrize(
    "statement",
    [
        "raise OrderNotFoundError('x')",
        "raise",
        "raise make_error()()",
        "error = Exception('built, not raised')",
    ],
)
def test_allows_a_specific_exception(project: Project, statement: str) -> None:
    assert project.codes(statement + "\n", CODE) == []


def test_generic_errors(project: Project) -> None:
    project.configure("rules.no-generic-error.generic_errors = ['RuntimeError']\n")
    source = "raise RuntimeError('x')\nraise Exception('y')\n"
    assert project.lines(source, CODE) == [1]
