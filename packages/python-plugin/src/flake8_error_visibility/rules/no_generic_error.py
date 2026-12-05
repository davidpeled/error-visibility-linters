"""ERV006 no-generic-error: raise a specific exception type, not `Exception`."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..handlers import last_name
from ..rule import Context, Problem, Rule, at

CODE = "ERV006"


def check(context: Context, options: Mapping[str, Any]) -> Iterator[Problem]:
    generic: list[str] = options["generic_errors"]
    for node in context.index.raises:
        if node.exc is None:
            continue
        raised = node.exc.func if isinstance(node.exc, ast.Call) else node.exc
        name = last_name(raised)
        if name not in generic:
            continue
        yield at(
            node.exc,
            CODE,
            f"A plain `{name}` cannot be told apart in logs, alerts or except clauses. Raise a "
            "specific exception class (e.g. `class OrderNotFoundError(Exception)`).",
        )


RULE = Rule(
    code=CODE,
    name="no-generic-error",
    description="Disallow raising `Exception` or `BaseException`; raise a type that names the "
    "failure",
    defaults={"generic_errors": ["Exception", "BaseException"]},
    check=check,
)
