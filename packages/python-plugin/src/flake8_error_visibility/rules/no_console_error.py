"""ERV007 no-console-error: `except` clauses report errors through the logger, not `print`."""

from __future__ import annotations

import ast
from collections.abc import Iterator, Mapping
from typing import Any

from ..handlers import dotted_name
from ..rule import Context, Problem, Rule, at

CODE = "ERV007"


def check(context: Context, options: Mapping[str, Any]) -> Iterator[Problem]:
    calls: list[str] = options["calls"]
    for handler in context.handlers:
        for node in handler.nodes(skip_handlers=True):
            if not isinstance(node, ast.Call):
                continue
            name = dotted_name(node.func)
            if name not in calls:
                continue
            yield at(
                node,
                CODE,
                f"`{name}(...)` writes the error where log collection, levels and context do not "
                "reach it. Use the logger instead (logger.exception).",
            )


RULE = Rule(
    code=CODE,
    name="no-console-error",
    description="Disallow reporting caught errors with `print` or `traceback.print_exc` instead of "
    "the logger",
    defaults={
        "calls": [
            "print",
            "pprint",
            "pprint.pprint",
            "traceback.print_exc",
            "traceback.print_exception",
            "traceback.print_tb",
            "sys.stderr.write",
            "sys.stdout.write",
        ]
    },
    check=check,
)
