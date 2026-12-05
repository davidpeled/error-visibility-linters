from __future__ import annotations

import pytest

from tests.conftest import Project

CODE = "ERV005"


@pytest.mark.parametrize(
    "call",
    [
        "logger.error('failed: %s', error)",
        "logger.error(f'failed: {error}')",
        "self._logger.warning('failed', extra={'error': str(error)})",
        "logging.error(repr(error))",
        "log.info('failed: ' + error.args[0])",
        "self.log.error('x'); logger.error(error)",
    ],
)
def test_reports_a_log_call_that_keeps_only_the_text(project: Project, call: str) -> None:
    source = f"try:\n    run()\nexcept ValueError as error:\n    {call}\n    raise\n"
    assert project.codes(source, CODE) == [CODE]


@pytest.mark.parametrize(
    "call",
    [
        "logger.exception('failed: %s', error)",
        "logger.error('failed: %s', error, exc_info=True)",
        "logger.warning('failed', exc_info=error)",
        "logger.error('failed')",
        "metrics.error(str(error))",
        "logger.child(str(error))",
        "get_logger().error(str(error))",
    ],
)
def test_allows_a_log_call_that_keeps_the_traceback(project: Project, call: str) -> None:
    source = f"try:\n    run()\nexcept ValueError as error:\n    {call}\n    raise\n"
    assert project.codes(source, CODE) == []


def test_unbound_handler(project: Project) -> None:
    source = "try:\n    run()\nexcept ValueError:\n    logger.error('failed')\n    raise\n"
    assert project.codes(source, CODE) == []


def test_custom_loggers(project: Project) -> None:
    project.configure("loggers = ['audit']\nlog_methods = ['record']\n")
    source = (
        "try:\n    run()\nexcept ValueError as error:\n"
        "    audit.record(str(error))\n    logger.error(str(error))\n    raise\n"
    )
    assert project.lines(source, CODE) == [4]
