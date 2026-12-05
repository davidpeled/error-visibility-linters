"""Error handlers (`except` clauses) and the facts the rules ask about them.

The counterpart of `utils/handlers.ts` in the ESLint plugin. Nothing here needs type information:
names are compared as written.
"""

from __future__ import annotations

import ast
from collections.abc import Iterator
from dataclasses import dataclass, field

from .settings import Settings, normalize

_SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.ClassDef)


def dotted_name(node: ast.AST) -> str | None:
    """`a.b.c` for a name or a chain of attributes, None for anything else."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        base = dotted_name(node.value)
        return None if base is None else f"{base}.{node.attr}"
    return None


def last_name(node: ast.AST) -> str | None:
    """`Exception` for `Exception` and `builtins.Exception`."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return None


def caught_types(handler: ast.ExceptHandler) -> list[str] | None:
    """The last names of the caught types; None for a bare `except:` or an unreadable type."""
    if handler.type is None:
        return None
    nodes = handler.type.elts if isinstance(handler.type, ast.Tuple) else [handler.type]
    names = [last_name(node) for node in nodes]
    return None if any(name is None for name in names) else [n for n in names if n is not None]


@dataclass
class Handler:
    """One `except` clause. Its body is walked once; the rules filter the nodes they need."""

    node: ast.ExceptHandler
    _views: dict[tuple[bool, bool], list[ast.AST]] = field(default_factory=dict, repr=False)
    _flags: list[tuple[bool, bool]] = field(default_factory=list, repr=False)

    @property
    def name(self) -> str | None:
        return self.node.name

    @property
    def body(self) -> list[ast.stmt]:
        return self.node.body

    @property
    def types(self) -> list[str] | None:
        return caught_types(self.node)

    def catches_any_of(self, names: list[str]) -> bool:
        types = self.types
        return types is not None and any(name in names for name in types)

    def catches_only(self, names: list[str]) -> bool:
        types = self.types
        return types is not None and all(name in names for name in types)

    def nodes(self, *, skip_scopes: bool = False, skip_handlers: bool = False) -> list[ast.AST]:
        """Every node in the body, optionally without nested scopes and nested `except` clauses."""
        key = (skip_scopes, skip_handlers)
        cached = self._views.get(key)
        if cached is not None:
            return cached
        if not self._views:
            nodes: list[ast.AST] = []
            scoped: list[bool] = []
            handled: list[bool] = []
            stack: list[tuple[ast.AST, bool, bool]] = [(n, False, False) for n in self.body]
            while stack:
                node, in_scope, in_handler = stack.pop()
                in_scope = in_scope or isinstance(node, _SCOPES)
                in_handler = in_handler or isinstance(node, ast.ExceptHandler)
                nodes.append(node)
                scoped.append(in_scope)
                handled.append(in_handler)
                stack.extend((child, in_scope, in_handler) for child in ast.iter_child_nodes(node))
            self._views[(False, False)] = nodes
            self._flags = list(zip(scoped, handled, strict=True))
        view = [
            node
            for node, (in_scope, in_handler) in zip(
                self._views[(False, False)], self._flags, strict=True
            )
            if not (skip_scopes and in_scope) and not (skip_handlers and in_handler)
        ]
        self._views[key] = view
        return view

    @property
    def is_empty(self) -> bool:
        """Only `pass`, `...` or a string: nothing runs."""
        return all(
            isinstance(statement, ast.Pass)
            or (isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Constant))
            for statement in self.body
        )

    @property
    def raises(self) -> bool:
        """Whether the handler raises, outside nested functions."""
        return any(isinstance(node, ast.Raise) for node in self.nodes(skip_scopes=True))

    def reads_error(self) -> bool:
        """Whether the bound name is read anywhere in the handler."""
        return self.name is not None and any(
            isinstance(node, ast.Name) and node.id == self.name and isinstance(node.ctx, ast.Load)
            for node in self.nodes()
        )

    def is_error(self, node: ast.AST | None) -> bool:
        return self.name is not None and isinstance(node, ast.Name) and node.id == self.name


@dataclass
class FileIndex:
    """What the rules look for in a file, found in one walk of the tree."""

    handlers: list[Handler]
    raises: list[ast.Raise]
    withs: list[ast.With | ast.AsyncWith]


_BLOCKS = ("body", "orelse", "finalbody", "handlers", "cases")


def index_tree(tree: ast.Module) -> FileIndex:
    """Statements only: handlers, `raise` and `with` never sit inside an expression, so expression
    trees (most of a file) are not walked."""
    index = FileIndex(handlers=[], raises=[], withs=[])
    stack: list[ast.AST] = list(tree.body)
    while stack:
        node = stack.pop()
        if isinstance(node, ast.ExceptHandler):
            index.handlers.append(Handler(node))
        elif isinstance(node, ast.Raise):
            index.raises.append(node)
        elif isinstance(node, ast.With | ast.AsyncWith):
            index.withs.append(node)
        for block in _BLOCKS:
            stack.extend(getattr(node, block, ()))
    return index


def is_log_call(node: ast.AST, settings: Settings) -> bool:
    """`<logger>.<method>(...)`: `logger.error(...)`, `self._log.warning(...)`, `log.info(...)`."""
    if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
        return False
    if node.func.attr not in settings.log_methods:
        return False
    name = last_name(node.func.value)
    return name is not None and normalize(name) in settings.loggers


def keeps_traceback(call: ast.Call) -> bool:
    """`logger.exception(...)` or a log call with `exc_info=`: the logger records the traceback."""
    assert isinstance(call.func, ast.Attribute)
    return call.func.attr == "exception" or any(kw.arg == "exc_info" for kw in call.keywords)


def log_calls(handler: Handler, settings: Settings) -> Iterator[ast.Call]:
    """Log calls in the handler, not in nested `except` clauses (they are handlers of their own)."""
    for node in handler.nodes(skip_handlers=True):
        if isinstance(node, ast.Call) and is_log_call(node, settings):
            yield node


def uses_error(handler: Handler, settings: Settings) -> bool:
    """The handler reads the error, or logs it with its traceback without naming it."""
    return handler.reads_error() or any(
        keeps_traceback(call) for call in log_calls(handler, settings)
    )
