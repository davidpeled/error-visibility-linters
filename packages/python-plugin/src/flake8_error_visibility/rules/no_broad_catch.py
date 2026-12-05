"""ERV003 no-broad-catch: catching `Exception` (or everything) tells errors apart or re-raises."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..handlers import Handler, uses_error
from ..rule import Context, Problem, Rule, at

CODE = "ERV003"


def _narrows(handler: Handler) -> bool:
    """`isinstance(error, ...)` in the handler."""
    return any(
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "isinstance"
        and bool(node.args)
        and handler.is_error(node.args[0])
        for node in handler.nodes()
    )


def check(context: Context, options: Mapping[str, Any]) -> Iterator[Problem]:
    for handler in context.handlers:
        bare = handler.node.type is None
        if not bare and not handler.catches_any_of(options["broad_types"]):
            continue
        # Empty and swallowing clauses are ERV001's and ERV002's problems.
        if handler.is_empty or handler.raises or not uses_error(handler, context.settings):
            continue
        if _narrows(handler):
            continue
        caught = "everything" if bare else "Exception"
        yield at(
            handler.node,
            CODE,
            f"This except clause catches {caught} and handles every error the same way, so "
            "unexpected failures (bugs, timeouts) look like the expected one. Catch the specific "
            "exception types, or re-raise what you did not expect.",
        )


RULE = Rule(
    code=CODE,
    name="no-broad-catch",
    description="Disallow catching `Exception` or everything without telling errors apart or "
    "re-raising",
    defaults={"broad_types": ["Exception", "BaseException"]},
    check=check,
)
