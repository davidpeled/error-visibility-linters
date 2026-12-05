"""flake8 entry point. Registered as `ERV` under `flake8.extension`."""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path
from typing import Any, ClassVar

from . import __version__
from .checker import check_tree


class ErrorVisibilityChecker:
    """flake8 runs one instance per file. Selection and `# noqa` are left to flake8."""

    name: ClassVar[str] = "flake8-error-visibility"
    version: ClassVar[str] = __version__

    def __init__(self, tree: ast.Module, filename: str) -> None:
        self.tree = tree
        self.filename = filename

    def run(self) -> Iterator[tuple[int, int, str, type[Any]]]:
        if self.filename in {"stdin", "-", "(none)"}:
            return
        for problem in check_tree(Path(self.filename), self.tree):
            yield problem.line, problem.col, problem.text(), type(self)
