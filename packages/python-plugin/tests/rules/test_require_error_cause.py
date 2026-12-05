from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV004"


@pytest.mark.parametrize(
    "clause",
    [
        "except KeyError as error:\n    raise LookupError('missing')",
        "except KeyError as error:\n    raise LookupError(str(error))",
        "except KeyError as error:\n    raise LookupError",
        "except KeyError:\n    raise LookupError('missing')",
        "except KeyError as error:\n    raise LookupError('missing') from None",
        "except KeyError as error:\n    if error:\n        raise LookupError('missing')",
    ],
)
def test_reports_a_raise_without_from(project: Project, clause: str) -> None:
    source = f"try:\n    run()\n{clause}\n"
    assert project.codes(source, CODE) == [CODE]


@pytest.mark.parametrize(
    "clause",
    [
        "except KeyError as error:\n    raise LookupError('missing') from error",
        "except KeyError as error:\n    raise LookupError('missing') from other",
        "except KeyError as error:\n    raise",
        "except KeyError as error:\n    raise error",
        "except KeyError as error:\n    def later():\n        raise LookupError('x')\n"
        "    schedule(later, error)",
    ],
)
def test_allows_a_chained_raise(project: Project, clause: str) -> None:
    assert project.codes(f"try:\n    run()\n{clause}\n", CODE) == []


def test_outside_a_handler(project: Project) -> None:
    assert project.codes("raise LookupError('missing')\n", CODE) == []


def test_nested_handlers_are_checked_once(project: Project) -> None:
    source = (
        "try:\n    run()\nexcept KeyError as outer:\n"
        "    try:\n        run()\n    except ValueError as inner:\n"
        "        raise LookupError('x') from inner\n"
        "    raise LookupError('y')\n"
    )
    assert project.lines(source, CODE) == [8]


def test_messages(project: Project) -> None:
    def message(clause: str) -> str:
        return project.problems(f"try:\n    run()\n{clause}\n")[0].message

    assert "`raise ... from error`" in message("except KeyError as error:\n    raise X()")
    assert "does not bind it" in message("except KeyError:\n    raise X()")
    assert "`from None` hides" in message("except KeyError as e:\n    raise X() from None")
    assert "`raise ... from e`" in message("except KeyError as e:\n    raise X() from None")
