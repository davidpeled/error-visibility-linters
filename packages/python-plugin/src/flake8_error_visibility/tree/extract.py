"""Reads the error graph of a project: who calls whom, what is raised, and who catches it.

The graph's format is documented in `tools/error-tree/README.md`; every language's `erv-tree` writes
the same.
"""

from __future__ import annotations

import ast
import builtins
import sys
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..cli import iter_files, lint_file
from ..handlers import Handler, is_log_call, last_name, uses_error
from ..rules import RULES
from ..settings import ConfigError, Settings, build_settings, settings_for
from .symbols import ClassInfo, Function, Module, Project

Json = dict[str, Any]
_FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
_RULE_NAMES = {rule.code: f"{rule.code} {rule.name}" for rule in RULES}
_TEXT_LIMIT = 160


@dataclass
class Site:
    """One call in the source, resolved or not. The notes can link any of them."""

    line: int
    end_line: int
    col: int
    text: str
    guards: list[int]
    to: list[str]
    candidates: list[str]
    open: bool
    """Whether the call may lead into the project although the parser could not follow it."""
    why: str | None = None


@dataclass
class Facts:
    function: Function
    sites: list[Site] = field(default_factory=list)
    raises: list[Json] = field(default_factory=list)
    tries: list[Json] = field(default_factory=list)
    problems: list[Json] = field(default_factory=list)

    @property
    def id(self) -> str:
        return self.function.id


class _Reader(ast.NodeVisitor):
    """Walks one function's own code, tracking the `try` blocks around each node."""

    def __init__(self, project: Project, facts: Facts, settings: Settings) -> None:
        self.project = project
        self.facts = facts
        self.settings = settings
        self.guards: list[int] = []
        """The `try` blocks whose handlers see an error raised here, innermost first."""
        self.inside: tuple[int, int, ast.ExceptHandler] | None = None
        """The innermost `except` clause around the node: (try, clause, node)."""

    def read(self) -> None:
        node = self.facts.function.node
        for statement in node.body:
            self.visit(statement)

    def _skip(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> None:
        for decorator in node.decorator_list:
            self.visit(decorator)

    visit_FunctionDef = _skip  # noqa: N815 - the names ast.NodeVisitor calls
    visit_AsyncFunctionDef = _skip  # noqa: N815

    def _block(self, statements: Iterable[ast.stmt], guards: list[int]) -> None:
        outer, self.guards = self.guards, guards
        for statement in statements:
            self.visit(statement)
        self.guards = outer

    def _try(self, node: ast.Try | ast.TryStar) -> None:
        index = len(self.facts.tries)
        clauses: list[Json] = []
        self.facts.tries.append({"line": node.lineno, "catches": clauses})
        guards = self.guards
        for clause in node.handlers:
            handler = Handler(clause)
            types = clause.type.elts if isinstance(clause.type, ast.Tuple) else [clause.type]
            clauses.append(
                {
                    "line": clause.lineno,
                    "types": [_name(kind) for kind in types if kind is not None],
                    "logs": sorted(
                        child.lineno
                        for child in handler.nodes(skip_scopes=True, skip_handlers=True)
                        if isinstance(child, ast.Call) and is_log_call(child, self.settings)
                    ),
                    "rethrows": [],
                    "uses": uses_error(handler, self.settings),
                    "filter": False,
                }
            )
        self._block(node.body, [index, *guards] if clauses else guards)
        outer = self.inside
        for position, clause in enumerate(node.handlers):
            self.inside = (index, position, clause)
            self._block(clause.body, guards)
        self.inside = outer
        self._block(node.orelse, guards)
        self._block(node.finalbody, guards)

    visit_Try = _try  # noqa: N815
    visit_TryStar = _try  # noqa: N815

    def _with(self, node: ast.With | ast.AsyncWith) -> None:
        guards = self.guards
        for item in node.items:
            self.visit(item)
            call = item.context_expr
            if isinstance(call, ast.Call) and last_name(call.func) == "suppress":
                self.facts.tries.append(
                    {
                        "line": node.lineno,
                        "catches": [
                            {
                                "line": node.lineno,
                                "types": [_name(kind) for kind in call.args],
                                "logs": [],
                                "rethrows": [],
                                "uses": False,
                                "filter": False,
                            }
                        ],
                    }
                )
                guards = [len(self.facts.tries) - 1, *guards]
        self._block(node.body, guards)

    visit_With = _with  # noqa: N815
    visit_AsyncWith = _with  # noqa: N815

    def visit_Raise(self, node: ast.Raise) -> None:
        inside = self.inside
        rethrown = node.exc is None or (
            inside is not None
            and inside[2].name is not None
            and isinstance(node.exc, ast.Name)
            and node.exc.id == inside[2].name
        )
        if rethrown and inside is not None:
            clause = self.facts.tries[inside[0]]["catches"][inside[1]]
            clause["rethrows"].append(node.lineno)
        else:
            raised = node.exc.func if isinstance(node.exc, ast.Call) else node.exc
            self.facts.raises.append(
                {
                    "line": node.lineno,
                    "col": node.col_offset + 1,
                    "error": "the current error" if raised is None else _name(raised),
                    "text": _line(self.facts.function.module, node.lineno),
                    "guards": list(self.guards),
                    "in": None if inside is None else [inside[0], inside[1]],
                }
            )
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call) -> None:
        self.facts.sites.append(self._site(node))
        self.generic_visit(node)

    def _site(self, node: ast.Call) -> Site:
        project, scope = self.project, self.facts.function
        to: list[str] = []
        targets = project.targets(node, scope)
        for target in targets:
            if isinstance(target, ClassInfo):
                init = project.method(target, "__init__")
                to.extend([init.id] if init else [])
            else:
                to.append(target.id)
        candidates: list[str] = []
        is_open = False
        func = node.func
        if not targets and isinstance(func, ast.Attribute):
            if project.type_of(func.value, scope) is None and not func.attr.startswith("__"):
                candidates = [
                    cls.methods[func.attr].id for cls in project.classes if func.attr in cls.methods
                ]
                is_open = bool(candidates)
        elif not targets and isinstance(func, ast.Name):
            # A call of a parameter or a variable: a callback, a handler taken from a table.
            is_open = project.lookup(func.id, scope) is None and not hasattr(builtins, func.id)
        end = node.func.end_lineno or node.lineno
        text = ast.unparse(func)
        return Site(
            line=end,
            end_line=node.end_lineno or end,
            col=node.col_offset + 1 if end == node.lineno else 1,
            text=text if len(text) <= _TEXT_LIMIT else text[:_TEXT_LIMIT] + "...",
            guards=list(self.guards),
            to=to,
            candidates=candidates,
            open=is_open,
        )


def _name(node: ast.expr) -> str:
    return last_name(node) or ast.unparse(node)[:_TEXT_LIMIT]


def _line(module: Module, line: int) -> str:
    return module.lines[line - 1].strip()[:_TEXT_LIMIT]


def _settings(path: Path) -> Settings:
    try:
        return settings_for(path)
    except ConfigError:  # lint_file reports it as ERV000 on the same file
        return build_settings({}, path.parent)


def _source_files(paths: Iterable[Path]) -> Iterator[Path]:
    """The files to read. Tests found in a folder are left out: they call the code like users do,
    and would show up as its entry points."""
    for path in paths:
        for found in iter_files([path]):
            below = found.relative_to(path).parts
            if not any(part == "tests" or part.startswith("test_") for part in below) and not (
                below and (found.stem.endswith("_test") or found.name == "conftest.py")
            ):
                yield found.resolve()


def read_project(paths: Iterable[Path], root: Path) -> tuple[Project, list[Facts]]:
    """Parse every file and read the facts of every function. Broken files are named on stderr."""
    project = Project()
    files: dict[str, Path] = {}
    for path in dict.fromkeys(_source_files(paths)):
        file = (path.relative_to(root) if path.is_relative_to(root) else path).as_posix()
        source = path.read_text(encoding="utf-8")
        try:
            tree = ast.parse(source, filename=str(path))
        except SyntaxError as error:
            print(f"erv-tree: skipped {file}:{error.lineno}: {error.msg}", file=sys.stderr)
            continue
        project.add(path, file, source, tree)
        files[file] = path
    project.link()

    every = [Facts(function) for function in project.functions]
    for facts in every:
        _Reader(project, facts, _settings(files[facts.function.module.file])).read()
    for file, path in files.items():
        owners = [facts for facts in every if facts.function.module.file == file]
        for problem in lint_file(path, (), ()):
            # Functions come outermost first, so the last one that holds the line is the innermost.
            owner = [facts for facts in owners if _holds(facts.function, problem.line)][-1]
            owner.problems.append(
                {
                    "line": problem.line,
                    "rule": _RULE_NAMES.get(problem.code, problem.code),
                    "message": problem.message,
                }
            )
    return project, every


def _holds(function: Function, line: int) -> bool:
    node = function.node
    return isinstance(node, ast.Module) or node.lineno <= line <= (node.end_lineno or node.lineno)


def _errors(project: Project, facts: list[Facts]) -> dict[str, Json]:
    """The base classes of every exception the graph names, so a handler can be matched."""
    errors: dict[str, Json] = {}
    queue = [name for item in facts for name in [entry["error"] for entry in item.raises]]
    classes = {cls.node.name: cls for cls in project.classes}
    while queue:
        name = queue.pop()
        if name in errors:
            continue
        builtin = getattr(builtins, name, None)
        if name in classes:
            bases = [_name(base) for base in classes[name].node.bases]
        elif isinstance(builtin, type) and issubclass(builtin, BaseException):
            bases = [base.__name__ for base in builtin.__bases__ if base is not object]
        else:
            continue
        errors[name] = {"bases": bases}
        queue.extend(bases)
    return errors


def prune(facts: list[Facts], error: str) -> list[Facts]:
    """Only the functions an `error` can pass through: those that raise it, and their callers."""
    callers: dict[str, list[str]] = {}
    for item in facts:
        for site in item.sites:
            for target in site.to:
                callers.setdefault(target, []).append(item.id)
    queue = [item.id for item in facts if any(entry["error"] == error for entry in item.raises)]
    keep: set[str] = set()
    while queue:
        current = queue.pop()
        if current not in keep:
            keep.add(current)
            queue.extend(callers.get(current, []))
    return [item for item in facts if item.id in keep]


def build_graph(project: Project, facts: list[Facts], name: str, error: str | None) -> Json:
    kept = prune(facts, error) if error else facts
    ids = {item.id for item in kept}
    functions: list[Json] = []
    unresolved: list[Json] = []
    for item in kept:
        function, node = item.function, item.function.node
        top = isinstance(node, ast.Module)
        calls: list[Json] = []
        for site in item.sites:
            to = [target for target in dict.fromkeys(site.to) if target in ids]
            if to:
                call = {"line": site.line, "col": site.col, "text": site.text, "to": to}
                call["guards"] = site.guards
                if site.why:
                    call["why"] = site.why
                calls.append(call)
            elif site.open and not site.to:
                entry = {"from": item.id, "line": site.line, "text": site.text}
                unresolved.append({**entry, "candidates": site.candidates})
        functions.append(
            {
                "id": item.id,
                "name": function.name,
                "file": function.module.file,
                "line": 1 if isinstance(node, ast.Module) else node.lineno,
                "col": 1 if isinstance(node, ast.Module) else node.col_offset + 1,
                "endLine": max(len(function.module.lines), 1)
                if isinstance(node, ast.Module)
                else node.end_lineno,
                "entry": top,
                "calls": calls,
                "raises": item.raises,
                "tries": item.tries,
                "problems": item.problems,
            }
        )
    return {
        "version": 1,
        "language": "python",
        "name": name,
        "functions": functions,
        "errors": _errors(project, kept),
        "unresolved": unresolved,
    }
