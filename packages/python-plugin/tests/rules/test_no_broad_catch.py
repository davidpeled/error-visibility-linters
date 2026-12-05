from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV003"


@pytest.mark.parametrize(
    "clause",
    [
        "except Exception as error:\n    logger.error('failed: %s', error)\n    return None",
        "except:\n    logger.exception('failed')\n    return None",
        "except BaseException:\n    logger.exception('failed')",
        "except (ValueError, Exception) as error:\n    report(error)",
        "except builtins.Exception as error:\n    report(error)",
        "except Exception as error:\n    if isinstance(other, ValueError):\n        report(error)",
    ],
)
def test_reports_a_broad_handler(project: Project, clause: str) -> None:
    source = f"def f():\n    try:\n        run()\n    {clause.replace(chr(10), chr(10) + '    ')}\n"
    assert project.lines(source, CODE) == [4]


@pytest.mark.parametrize(
    "clause",
    [
        "except ValueError as error:\n    report(error)",
        "except Exception as error:\n    report(error)\n    raise",
        "except Exception as error:\n    if isinstance(error, ValueError):\n        return None\n"
        "    report(error)",
        "except Exception:\n    return None",
        "except Exception:\n    pass",
        "except get_types() as error:\n    report(error)",
    ],
)
def test_allows_a_narrow_or_reraising_handler(project: Project, clause: str) -> None:
    source = f"def f():\n    try:\n        run()\n    {clause.replace(chr(10), chr(10) + '    ')}\n"
    assert project.codes(source, CODE) == []


def test_broad_types(project: Project) -> None:
    project.configure("rules.no-broad-catch.broad_types = ['Exception', 'OSError']\n")
    source = "try:\n    run()\nexcept OSError as error:\n    report(error)\n"
    assert project.lines(source, CODE) == [3]


def test_message_names_what_is_caught(project: Project) -> None:
    bare = project.problems("try:\n    run()\nexcept:\n    logger.exception('x')\n")
    assert "catches everything" in bare[0].message
    broad = project.problems("try:\n    run()\nexcept Exception:\n    logger.exception('x')\n")
    assert "catches Exception" in broad[0].message
