"""ERV004 require-error-cause: `raise X(...) from error` inside an `except` clause."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..rule import Context, Problem, Rule, at

CODE = "ERV004"


def check(context: Context, _options: Mapping[str, Any]) -> Iterator[Problem]:
    for handler in context.handlers:
        for node in handler.nodes(skip_scopes=True, skip_handlers=True):
            if not isinstance(node, ast.Raise) or node.exc is None or handler.is_error(node.exc):
                continue
            if node.cause is not None and not (
                isinstance(node.cause, ast.Constant) and node.cause.value is None
            ):
                continue
            if node.cause is not None:
                message = (
                    "`from None` hides the error this one replaces, with its traceback. "
                    f"Chain it instead: `raise ... from {handler.name or 'error'}`."
                )
            elif handler.name is None:
                message = (
                    "This raise drops the error it replaces from the explicit chain, and the "
                    "except clause does not bind it. Write `except ... as error:` and "
                    "`raise ... from error`."
                )
            else:
                message = (
                    "This raise drops the error it replaces from the explicit chain. Chain it: "
                    f"`raise ... from {handler.name}`."
                )
            yield at(node, CODE, message)


RULE = Rule(
    code=CODE,
    name="require-error-cause",
    description="Require exceptions raised in an `except` clause to chain the caught one with "
    "`from`",
    defaults={},
    check=check,
)
