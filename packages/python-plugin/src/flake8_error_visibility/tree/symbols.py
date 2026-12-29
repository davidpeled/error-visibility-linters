"""The functions and classes of a project, and the types its annotations name.

Syntax only: a type is what an annotation, a constructor call or a return annotation says. Where the
code does not say, the answer is "unknown" (`None`), never a guess.
"""

from __future__ import annotations

import ast
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path

FunctionNode = ast.FunctionDef | ast.AsyncFunctionDef
_FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)


@dataclass(eq=False)
class ClassInfo:
    name: str
    module: Module
    node: ast.ClassDef
    owner: Function
    """The function whose body holds the class (the module's top level, usually)."""
    methods: dict[str, Function] = field(default_factory=dict)
    subclasses: list[ClassInfo] = field(default_factory=list)


class External:
    """A type from outside the project: its methods are not in the tree."""


EXTERNAL = External()
Type = ClassInfo | External | None


@dataclass(eq=False)
class Function:
    """A function, a method, or the top level of a module."""

    id: str
    name: str
    module: Module
    node: FunctionNode | ast.Module
    parent: Function | None = None
    cls: ClassInfo | None = None
    functions: dict[str, Function] = field(default_factory=dict)
    classes: dict[str, ClassInfo] = field(default_factory=dict)
    _assigned: dict[str, ast.expr | None] | None = None

    @property
    def params(self) -> dict[str, ast.arg]:
        if isinstance(self.node, ast.Module):
            return {}
        args = self.node.args
        every = [*args.posonlyargs, *args.args, *args.kwonlyargs, args.vararg, args.kwarg]
        return {arg.arg: arg for arg in every if arg is not None}

    @property
    def assigned(self) -> dict[str, ast.expr | None]:
        """Local names: the value of a plain assignment, None for any other binding."""
        if self._assigned is None:
            self._assigned = {}
            for node in own_nodes(self.node):
                if isinstance(node, ast.Assign):
                    for target in node.targets:
                        if isinstance(target, ast.Name):
                            self._assigned.setdefault(target.id, node.value)
                elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
                    self._assigned[node.target.id] = None
                    self.annotated[node.target.id] = node.annotation
                elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
                    self._assigned.setdefault(node.id, None)
        return self._assigned

    annotated: dict[str, ast.expr] = field(default_factory=dict)


@dataclass(eq=False)
class Module:
    file: str
    """Path relative to the project, with forward slashes."""
    dotted: tuple[str, ...]
    tree: ast.Module
    lines: list[str]
    top: Function = field(init=False)
    imports: dict[str, tuple[tuple[str, ...], str | None]] = field(default_factory=dict)
    """Local name to (module, name in it); the name is None when the module itself is bound."""


def own_nodes(root: ast.AST) -> Iterator[ast.AST]:
    """The nodes below `root` that run as part of it: not those of nested functions."""
    stack = list(ast.iter_child_nodes(root))
    while stack:
        node = stack.pop()
        yield node
        if not isinstance(node, _FUNCTIONS):
            stack.extend(ast.iter_child_nodes(node))


class Project:
    """Every parsed module, with lookups by name."""

    def __init__(self) -> None:
        self.modules: list[Module] = []
        self.functions: list[Function] = []
        self.classes: list[ClassInfo] = []
        self._by_name: dict[str, list[Module]] = {}
        self._ids: set[str] = set()
        self._typing: set[int] = set()

    def add(self, path: Path, file: str, source: str, tree: ast.Module) -> None:
        dotted = tuple(Path(file).with_suffix("").parts)
        if dotted[-1] == "__init__":
            dotted = dotted[:-1]
        module = Module(file, dotted, tree, source.splitlines())
        module.top = Function(self._id(file, "<module>", 1), path.name, module, tree)
        self.modules.append(module)
        if dotted:
            self._by_name.setdefault(dotted[-1], []).append(module)
        self.functions.append(module.top)
        self._collect(tree, module.top, "")
        is_package = path.name == "__init__.py"
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    parts = tuple(alias.name.split("."))
                    module.imports[alias.asname or parts[0]] = (
                        parts if alias.asname else parts[:1],
                        None,
                    )
            elif isinstance(node, ast.ImportFrom):
                base = tuple(node.module.split(".")) if node.module else ()
                if node.level:
                    up = node.level - 1 if is_package else node.level
                    base = dotted[: max(len(dotted) - up, 0)] + base
                for alias in node.names:
                    module.imports[alias.asname or alias.name] = (base, alias.name)

    def link(self) -> None:
        """Connect classes to their project subclasses, once every module is added."""
        for cls in self.classes:
            for base in self.bases(cls):
                base.subclasses.append(cls)

    def _id(self, file: str, name: str, line: int) -> str:
        found = f"{file}#{name}"
        if found in self._ids:
            found = f"{found}@{line}"
        self._ids.add(found)
        return found

    def _collect(
        self, node: ast.AST, owner: Function, prefix: str, cls: ClassInfo | None = None
    ) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.ClassDef):
                name = prefix + child.name
                info = ClassInfo(name, owner.module, child, owner)
                self.classes.append(info)
                owner.classes.setdefault(child.name, info)
                self._collect(child, owner, f"{name}.", info)
            elif isinstance(child, _FUNCTIONS):
                name = prefix + child.name
                function = Function(
                    self._id(owner.module.file, name, child.lineno),
                    name,
                    owner.module,
                    child,
                    owner,
                    cls,
                )
                self.functions.append(function)
                (owner.functions if cls is None else cls.methods).setdefault(child.name, function)
                self._collect(child, function, f"{name}.")
            else:
                self._collect(child, owner, prefix, cls)

    def module_named(self, dotted: tuple[str, ...]) -> Module | None:
        """`ordering.errors` for `src/ordering/errors.py`, when only one file fits."""
        if not dotted:
            return None
        found = [m for m in self._by_name.get(dotted[-1], []) if m.dotted[-len(dotted) :] == dotted]
        return found[0] if len(found) == 1 else None

    def lookup(self, name: str, scope: Function) -> Function | ClassInfo | Module | External | None:
        """What a bare name means in `scope`; None for a variable or an undefined name."""
        current: Function | None = scope
        while current is not None:
            found = current.functions.get(name) or current.classes.get(name)
            if found is not None:
                return found
            if name in current.params or (current.parent and name in current.assigned):
                return None
            current = current.parent
        return self._imported(name, scope.module, set())

    def _imported(
        self, name: str, module: Module, seen: set[str]
    ) -> Function | ClassInfo | Module | External | None:
        if name not in module.imports or module.file in seen:
            return None
        seen.add(module.file)
        dotted, member = module.imports[name]
        if member is None:
            return self.module_named(dotted) or EXTERNAL
        submodule = self.module_named((*dotted, member))
        source = self.module_named(dotted)
        if source is None:
            return submodule or EXTERNAL
        return self.member(source, member, seen) or submodule or EXTERNAL

    def member(
        self, module: Module, name: str, seen: set[str] | None = None
    ) -> Function | ClassInfo | Module | External | None:
        """`module.name`, following re-exports."""
        top = module.top
        return (
            top.functions.get(name)
            or top.classes.get(name)
            or self._imported(name, module, seen or set())
        )

    def bases(self, cls: ClassInfo) -> list[ClassInfo]:
        found = (self.resolve(base, cls.owner) for base in cls.node.bases)
        return [base for base in found if isinstance(base, ClassInfo)]

    def resolve(
        self, node: ast.expr, scope: Function
    ) -> Function | ClassInfo | Module | External | None:
        """What a name or a dotted name refers to (not what it evaluates to)."""
        if isinstance(node, ast.Name):
            return self.lookup(node.id, scope)
        if isinstance(node, ast.Attribute):
            base = self.resolve(node.value, scope)
            if isinstance(base, Module):
                return self.member(base, node.attr)
            return base if isinstance(base, External) else None
        return None

    def method(self, cls: ClassInfo, name: str) -> Function | None:
        """The method `name` of a class, from its own body or a project base."""
        queue, seen = [cls], set()
        while queue:
            current = queue.pop(0)
            if current in seen:
                continue
            seen.add(current)
            if name in current.methods:
                return current.methods[name]
            queue.extend(self.bases(current))
        return None

    def methods(self, cls: ClassInfo, name: str) -> list[Function]:
        """The methods a call of `name` on a `cls` can run: the class's own and every override."""
        own = self.method(cls, name)
        found = [own] if own else []
        queue, seen = list(cls.subclasses), {cls}
        while queue:
            current = queue.pop()
            if current in seen:
                continue
            seen.add(current)
            if name in current.methods and current.methods[name] not in found:
                found.append(current.methods[name])
            queue.extend(current.subclasses)
        return found

    def annotation(self, node: ast.expr | None, scope: Function) -> Type:
        """The type an annotation names. `X | None`, `Optional[X]` and `"X"` are X."""
        if node is None:
            return None
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            try:
                return self.annotation(ast.parse(node.value, mode="eval").body, scope)
            except SyntaxError:
                return None
        if isinstance(node, ast.BinOp):
            sides = [self.annotation(side, scope) for side in (node.left, node.right)]
            return next((side for side in sides if isinstance(side, ClassInfo)), EXTERNAL)
        if isinstance(node, ast.Subscript):
            outer = node.value.attr if isinstance(node.value, ast.Attribute) else None
            outer = node.value.id if isinstance(node.value, ast.Name) else outer
            if outer in {"Optional", "Annotated", "Final"}:
                inner = node.slice.elts[0] if isinstance(node.slice, ast.Tuple) else node.slice
                return self.annotation(inner, scope)
            return self.annotation(node.value, scope)
        found = self.resolve(node, scope)
        if isinstance(found, ClassInfo):
            return found
        # A builtin such as `str` is not found in any scope: it is a type, only not one of ours.
        return EXTERNAL

    def type_of(self, node: ast.expr, scope: Function) -> Type:
        """The type of an expression, as far as the annotations and constructors tell."""
        if id(node) in self._typing:
            return None
        self._typing.add(id(node))
        try:
            return self._type_of(node, scope)
        finally:
            self._typing.discard(id(node))

    def _type_of(self, node: ast.expr, scope: Function) -> Type:
        if isinstance(node, ast.Name):
            return self._type_of_name(node.id, scope)
        if isinstance(node, ast.Attribute):
            base = self.type_of(node.value, scope)
            if isinstance(base, ClassInfo):
                return self._type_of_attribute(base, node.attr)
            if base is None and isinstance(self.resolve(node, scope), External):
                return EXTERNAL
            return base
        if isinstance(node, ast.Await):
            return self.type_of(node.value, scope)
        if isinstance(node, ast.Call):
            for target in self.targets(node, scope):
                if isinstance(target, ClassInfo):
                    return target
                if not isinstance(target.node, ast.Module):
                    return self.annotation(target.node.returns, target.parent or target)
            func = node.func
            if isinstance(func, ast.Attribute):
                return EXTERNAL if self.type_of(func.value, scope) is EXTERNAL else None
            return EXTERNAL if isinstance(self.resolve(func, scope), External) else None
        if isinstance(node, ast.BoolOp | ast.IfExp | ast.Subscript | ast.NamedExpr | ast.Starred):
            return None
        return EXTERNAL  # a literal, a comparison, an f-string

    def _type_of_name(self, name: str, scope: Function) -> Type:
        current: Function | None = scope
        while current is not None:
            params = current.params
            if name in params:
                if current.cls and name == next(iter(params)) and name in {"self", "cls"}:
                    return current.cls
                return self.annotation(params[name].annotation, current.parent or current)
            if name in current.assigned:
                if name in current.annotated:
                    return self.annotation(current.annotated[name], current)
                value = current.assigned[name]
                return None if value is None else self.type_of(value, current)
            current = current.parent
        found = self.lookup(name, scope)
        return found if isinstance(found, ClassInfo | External) else None

    def _type_of_attribute(self, cls: ClassInfo, name: str) -> Type:
        for statement in cls.node.body:
            if (
                isinstance(statement, ast.AnnAssign)
                and isinstance(statement.target, ast.Name)
                and statement.target.id == name
            ):
                return self.annotation(statement.annotation, cls.owner)
        for method in cls.methods.values():
            for node in own_nodes(method.node):
                target = (
                    node.targets[0]
                    if isinstance(node, ast.Assign)
                    else node.target
                    if isinstance(node, ast.AnnAssign)
                    else None
                )
                if not (
                    isinstance(target, ast.Attribute)
                    and target.attr == name
                    and isinstance(target.value, ast.Name)
                    and target.value.id == "self"
                ):
                    continue
                if isinstance(node, ast.AnnAssign):
                    return self.annotation(node.annotation, method)
                assert isinstance(node, ast.Assign)
                return self.type_of(node.value, method)
        for base in self.bases(cls):
            found = self._type_of_attribute(base, name)
            if found is not None:
                return found
        return None

    def targets(self, call: ast.Call, scope: Function) -> Sequence[Function | ClassInfo]:
        """The project functions a call runs, or the class it constructs. Empty when unknown."""
        func = call.func
        if isinstance(func, ast.Attribute):
            if (
                isinstance(func.value, ast.Call)
                and isinstance(func.value.func, ast.Name)
                and func.value.func.id == "super"
            ):
                method = scope
                while method.cls is None and method.parent is not None:
                    method = method.parent
                bases = self.bases(method.cls) if method.cls else []
                found = (self.method(base, func.attr) for base in bases)
                return [target for target in found if target is not None][:1]
            base = self.type_of(func.value, scope)
            if isinstance(base, ClassInfo):
                return self.methods(base, func.attr)
        if isinstance(func, ast.Name) and func.id == "cls":
            own = self.type_of(func, scope)
            return [own] if isinstance(own, ClassInfo) else []
        target = self.resolve(func, scope)
        return [target] if isinstance(target, Function | ClassInfo) else []
