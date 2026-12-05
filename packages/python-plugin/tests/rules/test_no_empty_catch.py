from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV001"


@pytest.mark.parametrize(
    "body",
    ["pass", "...", '"""Ignored on purpose."""', "pass\n    # still nothing"],
)
def test_reports_an_except_clause_that_runs_nothing(project: Project, body: str) -> None:
    source = f"try:\n    run()\nexcept ValueError:\n    {body}\n"
    assert project.lines(source, CODE) == [3]


@pytest.mark.parametrize(
    "source",
    [
        "try:\n    run()\nexcept ValueError as error:\n    logger.warning('bad', exc_info=error)\n",
        "try:\n    run()\nexcept ValueError:\n    raise\n",
        "try:\n    run()\nfinally:\n    pass\n",
    ],
)
def test_allows_an_except_clause_with_code(project: Project, source: str) -> None:
    assert project.codes(source, CODE) == []


def test_allowed_types(project: Project) -> None:
    project.configure("rules.no-empty-catch.allowed_types = ['StopIteration', 'KeyError']\n")
    source = (
        "try:\n    run()\nexcept StopIteration:\n    pass\n"
        "try:\n    run()\nexcept (KeyError, StopIteration):\n    pass\n"
        "try:\n    run()\nexcept (KeyError, ValueError):\n    pass\n"
        "try:\n    run()\nexcept:\n    pass\n"
    )
    assert project.lines(source, CODE) == [11, 15]
