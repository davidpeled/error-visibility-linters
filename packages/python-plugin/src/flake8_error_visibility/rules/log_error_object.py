"""ERV005 log-error-object: log calls in an `except` clause keep the traceback."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..handlers import keeps_traceback, log_calls
from ..rule import Context, Problem, Rule, at

CODE = "ERV005"


def check(context: Context, _options: Mapping[str, Any]) -> Iterator[Problem]:
    for handler in context.handlers:
        if handler.name is None:
            continue
        for call in log_calls(handler, context.settings):
            if keeps_traceback(call):
                continue
            mentions = any(
                isinstance(node, ast.Name) and node.id == handler.name for node in ast.walk(call)
            )
            if not mentions:
                continue
            yield at(
                call,
                CODE,
                f"This log call keeps only the text of `{handler.name}`, so its traceback and "
                "cause are lost. Use `logger.exception(...)` or pass `exc_info=True` (or "
                f"`exc_info={handler.name}`).",
            )


RULE = Rule(
    code=CODE,
    name="log-error-object",
    description="Require log calls in an `except` clause that mention the error to keep its "
    "traceback",
    defaults={},
    check=check,
)
