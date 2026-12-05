"""ERV001 no-empty-catch: an `except` clause runs some code."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import Any

from ..rule import Context, Problem, Rule, at

CODE = "ERV001"


def check(context: Context, options: Mapping[str, Any]) -> Iterator[Problem]:
    for handler in context.handlers:
        if not handler.is_empty or handler.catches_only(options["allowed_types"]):
            continue
        yield at(
            handler.node,
            CODE,
            "An empty except clause hides the error: nothing logs it and nothing sees it fail. "
            "Log it with context, re-raise it, or handle it in code.",
        )


RULE = Rule(
    code=CODE,
    name="no-empty-catch",
    description="Disallow `except` clauses that only `pass`",
    defaults={"allowed_types": []},
    check=check,
)
