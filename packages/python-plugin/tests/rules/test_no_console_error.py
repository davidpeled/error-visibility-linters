from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV007"


@pytest.mark.parametrize(
    "call",
    [
        "print('failed', error)",
        "traceback.print_exc()",
        "sys.stderr.write(str(error))",
        "pprint.pprint(error)",
    ],
)
def test_reports_console_output_in_a_handler(project: Project, call: str) -> None:
    source = f"try:\n    run()\nexcept ValueError as error:\n    {call}\n    raise\n"
    assert project.lines(source, CODE) == [4]


@pytest.mark.parametrize(
    "call",
    ["logger.exception('failed')", "printer.print(error)", "handlers[0](error)"],
)
def test_allows_the_logger(project: Project, call: str) -> None:
    source = f"try:\n    run()\nexcept ValueError as error:\n    {call}\n    raise\n"
    assert project.codes(source, CODE) == []


def test_outside_a_handler(project: Project) -> None:
    assert project.codes("print('hello')\n", CODE) == []


def test_nested_handlers_are_checked_once(project: Project) -> None:
    source = (
        "try:\n    run()\nexcept ValueError:\n"
        "    try:\n        run()\n    except KeyError:\n        print('inner')\n        raise\n"
        "    raise\n"
    )
    assert project.lines(source, CODE) == [7]


def test_calls(project: Project) -> None:
    project.configure("rules.no-console-error.calls = ['click.echo']\n")
    source = "try:\n    run()\nexcept ValueError:\n    click.echo('x')\n    print('y')\n    raise\n"
    assert project.lines(source, CODE) == [4]
