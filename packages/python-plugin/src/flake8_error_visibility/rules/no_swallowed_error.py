"""ERV002 no-swallowed-error: `except` clauses use the error or raise; no `suppress`."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..handlers import dotted_name, last_name, uses_error
from ..rule import Context, Problem, Rule, at

CODE = "ERV002"
SUPPRESS = frozenset({"suppress", "contextlib.suppress"})


def _suppressed(node: ast.Call, allowed: list[str]) -> bool:
    """Whether `suppress(...)` only suppresses allowed types."""
    names = [last_name(argument) for argument in node.args]
    return bool(names) and all(name in allowed for name in names)


def check(context: Context, options: Mapping[str, Any]) -> Iterator[Problem]:
    allowed: list[str] = options["allowed_types"]
    for handler in context.handlers:
        # An empty clause is ERV001's problem.
        if handler.is_empty or handler.catches_only(allowed) or handler.raises:
            continue
        if uses_error(handler, context.settings):
            continue
        yield at(
            handler.node,
            CODE,
            "This except clause swallows the error: it never reads it and never raises. Log it "
            "(logger.exception), re-raise it, or pass it on, so the failure stays visible.",
        )
    for node in context.index.withs:
        for item in node.items:
            call = item.context_expr
            if not isinstance(call, ast.Call) or dotted_name(call.func) not in SUPPRESS:
                continue
            if _suppressed(call, allowed):
                continue
            yield at(
                call,
                CODE,
                "contextlib.suppress swallows the error: nothing logs it and nothing sees it fail. "
                "Use try/except and log or handle the error.",
            )


RULE = Rule(
    code=CODE,
    name="no-swallowed-error",
    description="Disallow `except` clauses that neither use the error nor raise, and `suppress`",
    defaults={"allowed_types": []},
    check=check,
)
