"""What every rule shares: the rule record, the per-file context and the problem it reports."""

from __future__ import annotations

import ast
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, NamedTuple

from .handlers import FileIndex, Handler, index_tree
from .settings import TABLE, ConfigError, Settings


class Problem(NamedTuple):
    line: int
    col: int
    code: str
    message: str

    def text(self) -> str:
        return f"{self.code} {self.message}"


@dataclass
class Context:
    """One file being checked. The error handlers are collected once and shared by all rules."""

    path: Path
    tree: ast.Module
    settings: Settings
    _index: FileIndex | None = field(default=None, repr=False)

    @property
    def index(self) -> FileIndex:
        if self._index is None:
            self._index = index_tree(self.tree)
        return self._index

    @property
    def handlers(self) -> list[Handler]:
        """Every `except` clause in the file."""
        return self.index.handlers


Check = Callable[[Context, Mapping[str, Any]], Iterator[Problem]]


@dataclass(frozen=True)
class Rule:
    code: str
    name: str
    description: str
    defaults: Mapping[str, Any]
    check: Check

    def options(self, settings: Settings) -> dict[str, Any]:
        """The rule's defaults, overridden by `[tool.error-visibility.rules.<name>]`."""
        given = settings.rules.get(self.name, {})
        unknown = sorted(set(given) - set(self.defaults))
        if unknown:
            allowed = ", ".join(sorted(self.defaults)) or "none"
            raise ConfigError(
                f"[{TABLE}.rules.{self.name}] has unknown option(s): {', '.join(unknown)}. "
                f"Allowed: {allowed}."
            )
        for key, value in given.items():
            if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
                raise ConfigError(f"[{TABLE}.rules.{self.name}] {key} must be a list of strings.")
        return {**self.defaults, **given}

    def run(self, context: Context) -> Iterator[Problem]:
        return self.check(context, self.options(context.settings))


def at(node: ast.stmt | ast.expr | ast.excepthandler, code: str, message: str) -> Problem:
    """A problem at a node."""
    return Problem(node.lineno, node.col_offset, code, message)
