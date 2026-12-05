from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV002"


@pytest.mark.parametrize(
    "handler",
    [
        "except Exception:\n    return None",
        "except Exception as error:\n    return None",
        "except ValueError as error:\n    logger.warning('bad value')",
        "except ValueError as error:\n    def later():\n        raise\n    schedule(later)",
    ],
)
def test_reports_a_handler_that_neither_uses_the_error_nor_raises(
    project: Project, handler: str
) -> None:
    source = (
        f"def f():\n    try:\n        run()\n    {handler.replace(chr(10), chr(10) + '    ')}\n"
    )
    assert project.lines(source, CODE) == [4]


@pytest.mark.parametrize(
    "handler",
    [
        "except ValueError as error:\n    return Result.fail(error)",
        "except ValueError as error:\n    logger.warning('bad value: %s', error)",
        "except ValueError:\n    logger.exception('bad value')",
        "except ValueError:\n    logger.warning('bad value', exc_info=True)",
        "except ValueError:\n    raise LookupError('x') from None",
        "except ValueError:\n    pass",
    ],
)
def test_allows_a_handler_that_uses_the_error_or_raises(project: Project, handler: str) -> None:
    source = (
        f"def f():\n    try:\n        run()\n    {handler.replace(chr(10), chr(10) + '    ')}\n"
    )
    assert project.codes(source, CODE) == []


def test_reports_contextlib_suppress(project: Project) -> None:
    source = (
        "import contextlib\n"
        "from contextlib import suppress\n"
        "with contextlib.suppress(FileNotFoundError):\n    run()\n"
        "with open('x'), suppress(OSError, ValueError):\n    run()\n"
        "with suppress():\n    run()\n"
        "with lock:\n    run()\n"
        "with make():\n    run()\n"
        "with closing(x):\n    run()\n"
    )
    assert project.lines(source, CODE) == [3, 5, 7]


def test_allowed_types(project: Project) -> None:
    project.configure("rules.no-swallowed-error.allowed_types = ['FileNotFoundError']\n")
    source = (
        "from contextlib import suppress\n"
        "with suppress(FileNotFoundError):\n    run()\n"
        "try:\n    run()\nexcept FileNotFoundError:\n    found = False\n"
        "try:\n    run()\nexcept OSError:\n    found = False\n"
    )
    assert project.lines(source, CODE) == [10]
