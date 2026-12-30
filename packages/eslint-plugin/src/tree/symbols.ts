import { AST_NODE_TYPES, type TSESTree } from "@typescript-eslint/utils";
import path from "node:path";

/*
 * The functions, classes and interfaces of a project, and the types its annotations name. Syntax only: a type is
 * what an annotation, a `new` or a return annotation says. Where the code does not say, the answer is `null`
 * ("unknown"), never a guess.
 */

export type FunctionNode =
  TSESTree.FunctionDeclaration | TSESTree.FunctionExpression | TSESTree.ArrowFunctionExpression;

/** Where a value or a type is written, so it can be looked up from there. */
interface Written {
  type?: TSESTree.TypeNode;
  value?: TSESTree.Node;
  scope: Func;
}

/** A class, an interface or an object literal: anything with methods. */
export interface Shape {
  name: string;
  scope: Func;
  methods: Map<string, Func>;
  fields: Map<string, Written>;
  /** What it extends or implements, as written. */
  parents: TSESTree.Node[];
  /** Project shapes that extend or implement this one. */
  children: Shape[];
}

/** A function, a method, or the top level of a file (`node` is the program). */
export interface Func {
  id: string;
  name: string;
  module: Module;
  node: FunctionNode | TSESTree.Program;
  parent: Func | null;
  shape: Shape | null;
  functions: Map<string, Func>;
  shapes: Map<string, Shape>;
  /** Parameters and variables. An empty entry is a name whose value says nothing. */
  variables: Map<string, Written>;
}

export interface Module {
  file: string;
  ast: TSESTree.Program;
  lines: readonly string[];
  top: Func;
  /** Local name to the module and the name in it (`*` for the whole module). */
  imports: Map<string, { source: string; name: string }>;
  /** Exported name to a local name, or to a name in another module. */
  exports: Map<string, { source: string | null; name: string }>;
  exportAll: string[];
}

/** A type or a value from outside the project: its methods are not in the tree. */
export const EXTERNAL = "external";
export type Type = Shape | typeof EXTERNAL | null;
type Found = Func | Shape | Module | typeof EXTERNAL | null;

const isModule = (found: Found): found is Module =>
  found !== null && typeof found === "object" && "ast" in found;
export const isFunc = (found: Found): found is Func =>
  found !== null && typeof found === "object" && "functions" in found;
export const isShape = (found: Found): found is Shape =>
  found !== null && typeof found === "object" && "methods" in found;

export function isFunctionNode(node: TSESTree.Node): node is FunctionNode {
  return (
    node.type === AST_NODE_TYPES.FunctionDeclaration ||
    node.type === AST_NODE_TYPES.FunctionExpression ||
    node.type === AST_NODE_TYPES.ArrowFunctionExpression
  );
}

/** The direct child nodes, in source order as the parser stores them. */
export function childrenOf(node: TSESTree.Node): TSESTree.Node[] {
  const found: TSESTree.Node[] = [];
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    if (key === "parent" || key === "loc" || key === "range") continue;
    for (const child of Array.isArray(value) ? (value as unknown[]) : [value]) {
      if (typeof (child as TSESTree.Node | null)?.type === "string") {
        found.push(child as TSESTree.Node);
      }
    }
  }
  return found;
}

/** `a` for the keys `a`, `"a"` and `#a` (kept as `#a`); null for a computed key. */
export function keyName(key: TSESTree.Node, computed = false): string | null {
  if (key.type === AST_NODE_TYPES.PrivateIdentifier) return `#${key.name}`;
  if (key.type === AST_NODE_TYPES.Identifier && !computed) return key.name;
  return key.type === AST_NODE_TYPES.Literal && typeof key.value === "string" ? key.value : null;
}

/** The expression inside `(x as T)`, `x!`, `x satisfies T`, `x?.y` and `await x`. */
export function unwrap(node: TSESTree.Node): TSESTree.Node {
  let current = node;
  while (
    current.type === AST_NODE_TYPES.TSAsExpression ||
    current.type === AST_NODE_TYPES.TSNonNullExpression ||
    current.type === AST_NODE_TYPES.TSSatisfiesExpression ||
    current.type === AST_NODE_TYPES.ChainExpression
  ) {
    current = current.expression;
  }
  return current;
}

const EXTENSION = /\.(d\.)?[cm]?[jt]sx?$/;

export class Project {
  readonly modules: Module[] = [];
  readonly functions: Func[] = [];
  readonly shapes: Shape[] = [];
  /** Every function written with a name; the others run as part of the function around them. */
  readonly named = new Map<TSESTree.Node, Func>();
  readonly #literals = new Map<TSESTree.Node, Shape>();
  readonly #byStem = new Map<string, Module>();
  readonly #ids = new Set<string>();
  readonly #typing = new Set<TSESTree.Node>();

  add(file: string, ast: TSESTree.Program, lines: readonly string[]): void {
    const module = {
      file,
      ast,
      lines,
      imports: new Map(),
      exports: new Map(),
      exportAll: [],
    } as unknown as Module;
    module.top = this.#func(module, "<module>", path.posix.basename(file), ast, null, null);
    this.modules.push(module);
    this.#byStem.set(file.replace(EXTENSION, ""), module);
    for (const statement of ast.body) this.#readImports(module, statement);
    this.#collect(ast, module.top, "");
  }

  /** Connect shapes to the project shapes that extend or implement them, once every file is added. */
  link(): void {
    for (const shape of this.shapes) {
      for (const parent of this.parentsOf(shape)) parent.children.push(shape);
    }
  }

  #func(
    module: Module,
    idName: string,
    name: string,
    node: FunctionNode | TSESTree.Program,
    parent: Func | null,
    shape: Shape | null,
  ): Func {
    let id = `${module.file}#${idName}`;
    if (this.#ids.has(id)) id += `@${node.loc.start.line}`;
    this.#ids.add(id);
    const func: Func = {
      id,
      name,
      module,
      node,
      parent,
      shape,
      functions: new Map(),
      shapes: new Map(),
      variables: new Map(),
    };
    this.functions.push(func);
    this.named.set(node, func);
    return func;
  }

  #shape(name: string, scope: Func, parents: (TSESTree.Node | null | undefined)[]): Shape {
    const shape: Shape = {
      name,
      scope,
      methods: new Map(),
      fields: new Map(),
      parents: parents.filter((node) => node !== null && node !== undefined),
      children: [],
    };
    this.shapes.push(shape);
    return shape;
  }

  #readImports(module: Module, statement: TSESTree.ProgramStatement): void {
    if (statement.type === AST_NODE_TYPES.ImportDeclaration) {
      const source = statement.source.value;
      for (const item of statement.specifiers) {
        const name =
          item.type === AST_NODE_TYPES.ImportNamespaceSpecifier
            ? "*"
            : item.type === AST_NODE_TYPES.ImportDefaultSpecifier
              ? "default"
              : (keyName(item.imported) ?? "*");
        module.imports.set(item.local.name, { source, name });
      }
    } else if (statement.type === AST_NODE_TYPES.ExportAllDeclaration) {
      if (!statement.exported) module.exportAll.push(statement.source.value);
    } else if (statement.type === AST_NODE_TYPES.ExportNamedDeclaration) {
      for (const item of statement.specifiers) {
        module.exports.set(keyName(item.exported) ?? "", {
          source: statement.source?.value ?? null,
          name: keyName(item.local) ?? "",
        });
      }
    } else if (
      statement.type === AST_NODE_TYPES.ExportDefaultDeclaration &&
      statement.declaration.type === AST_NODE_TYPES.Identifier
    ) {
      module.exports.set("default", { source: null, name: statement.declaration.name });
    }
  }

  /** Records what `node` declares in `scope`. `expected` is the type its value is written for, if any. */
  #collect(
    node: TSESTree.Node,
    scope: Func,
    prefix: string,
    hint: string | null = null,
    expected: TSESTree.TypeNode | null = null,
  ): void {
    if (isFunctionNode(node)) {
      const name = node.id?.name ?? hint;
      if (name === null) return this.#collectParts(node, scope, prefix, expected);
      const func = this.#func(scope.module, prefix + name, prefix + name, node, scope, null);
      if (!scope.functions.has(name)) scope.functions.set(name, func);
      return this.#collectBody(func, `${prefix}${name}.`);
    }
    switch (node.type) {
      case AST_NODE_TYPES.ClassDeclaration:
      case AST_NODE_TYPES.ClassExpression:
        return this.#collectClass(node, scope, prefix, node.id?.name ?? hint ?? "class");
      case AST_NODE_TYPES.TSInterfaceDeclaration: {
        const shape = this.#shape(prefix + node.id.name, scope, node.extends);
        scope.shapes.set(node.id.name, shape);
        return this.#collectMembers(node.body.body, shape);
      }
      case AST_NODE_TYPES.TSTypeAliasDeclaration:
        if (node.typeAnnotation.type === AST_NODE_TYPES.TSTypeLiteral) {
          const shape = this.#shape(prefix + node.id.name, scope, []);
          scope.shapes.set(node.id.name, shape);
          this.#collectMembers(node.typeAnnotation.members, shape);
        }
        return;
      case AST_NODE_TYPES.ObjectExpression:
        return this.#collectObject(node, scope, prefix, hint, expected);
      case AST_NODE_TYPES.VariableDeclarator: {
        const type =
          node.id.type === AST_NODE_TYPES.Identifier
            ? node.id.typeAnnotation?.typeAnnotation
            : null;
        if (node.id.type === AST_NODE_TYPES.Identifier) {
          scope.variables.set(node.id.name, {
            scope,
            ...(type ? { type } : {}),
            ...(node.init ? { value: node.init } : {}),
          });
          if (node.init) this.#collect(node.init, scope, prefix, node.id.name, type ?? null);
        } else {
          this.#bind(node.id, scope);
          if (node.init) this.#collect(node.init, scope, prefix);
        }
        return;
      }
      case AST_NODE_TYPES.AssignmentExpression: {
        const name =
          node.left.type === AST_NODE_TYPES.MemberExpression ? keyName(node.left.property) : null;
        this.#collect(node.left, scope, prefix);
        return this.#collect(node.right, scope, prefix, name);
      }
      case AST_NODE_TYPES.ExportDefaultDeclaration:
        return this.#collect(node.declaration, scope, prefix, "default");
      case AST_NODE_TYPES.ReturnStatement:
        if (node.argument) this.#collect(node.argument, scope, prefix, null, expected);
        return;
      case AST_NODE_TYPES.TSAsExpression:
      case AST_NODE_TYPES.TSSatisfiesExpression:
        return this.#collect(node.expression, scope, prefix, hint, node.typeAnnotation);
      case AST_NODE_TYPES.TSNonNullExpression:
        return this.#collect(node.expression, scope, prefix, hint, expected);
      default:
        return childrenOf(node).forEach((child) =>
          // A return value is still "for" the function's type inside its blocks, not inside other values.
          this.#collect(child, scope, prefix, null, /Statement$/.test(node.type) ? expected : null),
        );
    }
  }

  /** A callback without a name: its variables join the scope around it. */
  #collectParts(
    node: FunctionNode,
    scope: Func,
    prefix: string,
    expected: TSESTree.TypeNode | null,
  ): void {
    node.params.forEach((param) => this.#bind(param, scope));
    const returns = node.returnType?.typeAnnotation ?? expected;
    this.#collect(node.body, scope, prefix, null, returns);
  }

  #collectBody(func: Func, prefix: string): void {
    const node = func.node as FunctionNode;
    node.params.forEach((param) => this.#bind(param, func));
    node.params.forEach((param) => this.#collect(param, func, prefix));
    // An overload or an abstract method has no body.
    const body = node.body as TSESTree.Node | null;
    if (body) this.#collect(body, func, prefix, null, node.returnType?.typeAnnotation ?? null);
  }

  #bind(pattern: TSESTree.Node, scope: Func): void {
    if (pattern.type === AST_NODE_TYPES.Identifier) {
      const type = pattern.typeAnnotation?.typeAnnotation;
      scope.variables.set(pattern.name, { scope, ...(type ? { type } : {}) });
    } else if (pattern.type === AST_NODE_TYPES.AssignmentPattern) {
      this.#bind(pattern.left, scope);
    } else if (pattern.type === AST_NODE_TYPES.TSParameterProperty) {
      this.#bind(pattern.parameter, scope);
    } else if (pattern.type === AST_NODE_TYPES.Property) {
      this.#bind(pattern.value, scope);
    } else if (pattern.type === AST_NODE_TYPES.RestElement) {
      this.#bind(pattern.argument, scope);
    } else if (
      pattern.type === AST_NODE_TYPES.ArrayPattern ||
      pattern.type === AST_NODE_TYPES.ObjectPattern
    ) {
      const items: (TSESTree.Node | null)[] =
        pattern.type === AST_NODE_TYPES.ArrayPattern ? pattern.elements : pattern.properties;
      items.forEach((item) => item && this.#bind(item, scope));
    }
  }

  #collectClass(
    node: TSESTree.ClassDeclaration | TSESTree.ClassExpression,
    scope: Func,
    prefix: string,
    className: string,
  ): void {
    const parents = [node.superClass, ...node.implements.map((item) => item.expression)];
    const shape = this.#shape(prefix + className, scope, parents);
    scope.shapes.set(className, shape);
    const inner = `${prefix}${className}.`;
    for (const member of node.body.body) {
      if (member.type === AST_NODE_TYPES.StaticBlock) {
        this.#collect(member, scope, inner);
        continue;
      }
      if (!("key" in member)) continue;
      const name = keyName(member.key, member.computed) ?? "[computed]";
      const value = member.value as TSESTree.Node | null;
      if (value && isFunctionNode(value)) {
        const func = this.#func(scope.module, inner + name, inner + name, value, scope, shape);
        if (!shape.methods.has(name)) shape.methods.set(name, func);
        this.#collectBody(func, `${inner}${name}.`);
        for (const param of value.params) {
          if (name === "constructor" && param.type === AST_NODE_TYPES.TSParameterProperty) {
            const id =
              param.parameter.type === AST_NODE_TYPES.Identifier
                ? param.parameter
                : param.parameter.left;
            if (id.type !== AST_NODE_TYPES.Identifier) continue;
            const type = id.typeAnnotation?.typeAnnotation;
            shape.fields.set(id.name, { scope: func, ...(type ? { type } : {}) });
          }
        }
        continue;
      }
      if (
        member.type === AST_NODE_TYPES.PropertyDefinition ||
        member.type === AST_NODE_TYPES.AccessorProperty
      ) {
        const type = member.typeAnnotation?.typeAnnotation;
        shape.fields.set(name, {
          scope,
          ...(type ? { type } : {}),
          ...(value ? { value } : {}),
        });
        if (value) this.#collect(value, scope, inner, name, type ?? null);
      }
    }
  }

  #collectMembers(members: TSESTree.TypeElement[], shape: Shape): void {
    for (const member of members) {
      if (member.type !== AST_NODE_TYPES.TSPropertySignature) continue;
      const name = keyName(member.key, member.computed);
      const type = member.typeAnnotation?.typeAnnotation;
      if (name && type) shape.fields.set(name, { scope: shape.scope, type });
    }
  }

  #collectObject(
    node: TSESTree.ObjectExpression,
    scope: Func,
    prefix: string,
    hint: string | null,
    expected: TSESTree.TypeNode | null,
  ): void {
    const shape = this.#shape(prefix + (hint ?? "object"), scope, [expected]);
    this.#literals.set(node, shape);
    const inner = hint ? `${prefix}${hint}.` : prefix;
    for (const property of node.properties) {
      if (property.type === AST_NODE_TYPES.SpreadElement) {
        this.#collect(property.argument, scope, prefix);
        continue;
      }
      const name = keyName(property.key, property.computed);
      const value = property.value;
      if (name && isFunctionNode(value)) {
        const func = this.#func(scope.module, inner + name, inner + name, value, scope, shape);
        shape.methods.set(name, func);
        this.#collectBody(func, `${inner}${name}.`);
      } else {
        if (name) shape.fields.set(name, { scope, value });
        this.#collect(value, scope, inner, name);
      }
    }
  }

  /** The file an import names, when it is in the project: a relative path, or an alias only one file fits. */
  #moduleOf(source: string, from: Module): Module | null {
    const stem = source.replace(EXTENSION, "");
    if (stem.startsWith(".")) {
      const base = path.posix.join(path.posix.dirname(from.file), stem);
      return this.#byStem.get(base) ?? this.#byStem.get(path.posix.join(base, "index")) ?? null;
    }
    const alias = /^(?:@|~|#|src)\/?(.+)$/.exec(stem)?.[1];
    if (!alias) return null;
    const fits = [...this.#byStem].filter(([candidate]) =>
      [alias, `${alias}/index`].some((end) => candidate === end || candidate.endsWith(`/${end}`)),
    );
    return fits.length === 1 ? fits[0]![1] : null;
  }

  #exported(module: Module, name: string, seen = new Set<string>()): Found {
    if (name === "*") return module;
    const key = `${module.file}#${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const entry = module.exports.get(name);
    if (entry) {
      if (entry.source === null) return this.#topLevel(module, entry.name, seen);
      const source = this.#moduleOf(entry.source, module);
      return source ? this.#exported(source, entry.name, seen) : EXTERNAL;
    }
    const local = this.#topLevel(module, name, seen);
    if (local) return local;
    for (const source of module.exportAll) {
      const target = this.#moduleOf(source, module);
      const found = target && this.#exported(target, name, seen);
      if (found) return found;
    }
    return null;
  }

  #topLevel(module: Module, name: string, seen: Set<string>): Found {
    const found = module.top.functions.get(name) ?? module.top.shapes.get(name);
    if (found) return found;
    const entry = module.imports.get(name);
    if (!entry) return null;
    const source = this.#moduleOf(entry.source, module);
    return source ? this.#exported(source, entry.name, seen) : EXTERNAL;
  }

  /** The variable a module exports as `name`, following re-exports. */
  #exportedValue(module: Module, name: string, seen: Set<Module>): Written | null {
    if (seen.has(module)) return null;
    seen.add(module);
    const entry = module.exports.get(name);
    const local = entry && entry.source === null ? entry.name : name;
    const own = module.top.variables.get(local);
    if (own) return own;
    const sources = entry?.source ? [entry.source] : module.exportAll;
    for (const source of sources) {
      const target = this.#moduleOf(source, module);
      const found = target && this.#exportedValue(target, entry?.name ?? name, seen);
      if (found) return found;
    }
    return null;
  }

  /** What a bare name means in `scope`; null for a variable or an unknown name. */
  lookup(name: string, scope: Func): Found {
    for (let current: Func | null = scope; current; current = current.parent) {
      const found = current.functions.get(name) ?? current.shapes.get(name);
      if (found) return found;
      if (current.variables.has(name)) return null;
    }
    return this.#topLevel(scope.module, name, new Set());
  }

  /** Whether a name is a variable or a parameter of the project, as opposed to a global. */
  isVariable(name: string, scope: Func): boolean {
    for (let current: Func | null = scope; current; current = current.parent) {
      if (current.variables.has(name)) return true;
    }
    return false;
  }

  /** What a name or a dotted name refers to (not what it evaluates to). */
  #resolve(node: TSESTree.Node, scope: Func): Found {
    if (node.type === AST_NODE_TYPES.Identifier) return this.lookup(node.name, scope);
    if (node.type === AST_NODE_TYPES.TSTypeReference) return this.#resolve(node.typeName, scope);
    if (
      node.type === AST_NODE_TYPES.TSInterfaceHeritage ||
      node.type === AST_NODE_TYPES.TSClassImplements
    ) {
      return this.#resolve(node.expression, scope);
    }
    const [object, property] =
      node.type === AST_NODE_TYPES.TSQualifiedName
        ? [node.left, node.right]
        : node.type === AST_NODE_TYPES.MemberExpression
          ? [node.object, node.property]
          : [null, null];
    if (!object) return null;
    const base = this.#resolve(object, scope);
    if (isModule(base)) return this.#exported(base, keyName(property) ?? "");
    return base === EXTERNAL ? EXTERNAL : null;
  }

  parentsOf(shape: Shape): Shape[] {
    return shape.parents.map((node) => this.#resolve(node, shape.scope)).filter(isShape);
  }

  /** The methods a call of `name` on a `shape` can run: its own or inherited one, and every override. */
  methods(shape: Shape, name: string): Func[] {
    const found = new Set<Func>();
    const up = [shape];
    for (const seen = new Set<Shape>(); up.length > 0;) {
      const current = up.shift()!;
      if (seen.has(current)) continue;
      seen.add(current);
      const own = current.methods.get(name);
      if (own) {
        found.add(own);
        break;
      }
      up.push(...this.parentsOf(current));
    }
    const down = [...shape.children];
    for (const seen = new Set([shape]); down.length > 0;) {
      const current = down.shift()!;
      if (seen.has(current)) continue;
      seen.add(current);
      const own = current.methods.get(name);
      if (own) found.add(own);
      down.push(...current.children);
    }
    return [...found].filter((func) => (func.node as FunctionNode).body as TSESTree.Node | null);
  }

  /** The type an annotation names. `T | undefined` and `Promise<T>` are T. */
  #annotation(node: TSESTree.TypeNode, scope: Func): Type {
    if (node.type === AST_NODE_TYPES.TSUnionType) {
      const types = node.types.map((type) => this.#annotation(type, scope));
      return types.find(isShape) ?? EXTERNAL;
    }
    if (node.type !== AST_NODE_TYPES.TSTypeReference) return EXTERNAL;
    const wrapper = node.typeName.type === AST_NODE_TYPES.Identifier ? node.typeName.name : "";
    const inner = node.typeArguments?.params[0];
    if (inner && ["Promise", "Awaited", "Readonly", "Partial"].includes(wrapper)) {
      return this.#annotation(inner, scope);
    }
    const found = this.#resolve(node, scope);
    return isShape(found) ? found : EXTERNAL;
  }

  #written(written: Written): Type {
    if (written.type) return this.#annotation(written.type, written.scope);
    return written.value ? this.typeOf(written.value, written.scope) : null;
  }

  /** The shape `this` is in `scope`. */
  thisOf(scope: Func): Shape | null {
    for (let current: Func | null = scope; current; current = current.parent) {
      if (current.shape) return current.shape;
      if (current.node.type === AST_NODE_TYPES.FunctionDeclaration) return null;
    }
    return null;
  }

  /** The type of an expression, as far as annotations and constructors tell. */
  typeOf(node: TSESTree.Node, scope: Func): Type {
    if (this.#typing.has(node)) return null;
    this.#typing.add(node);
    try {
      return this.#typeOf(node, scope);
    } finally {
      this.#typing.delete(node);
    }
  }

  #typeOf(node: TSESTree.Node, scope: Func): Type {
    switch (node.type) {
      case AST_NODE_TYPES.TSAsExpression:
        return this.#annotation(node.typeAnnotation, scope);
      case AST_NODE_TYPES.TSSatisfiesExpression:
      case AST_NODE_TYPES.TSNonNullExpression:
      case AST_NODE_TYPES.ChainExpression:
        return this.typeOf(node.expression, scope);
      case AST_NODE_TYPES.AwaitExpression:
        return this.typeOf(node.argument, scope);
      case AST_NODE_TYPES.ThisExpression:
        return this.thisOf(scope);
      case AST_NODE_TYPES.ObjectExpression:
        return this.#literals.get(node) ?? EXTERNAL;
      case AST_NODE_TYPES.Identifier: {
        for (let current: Func | null = scope; current; current = current.parent) {
          const variable = current.variables.get(node.name);
          if (variable) return this.#written(variable);
        }
        const found = this.lookup(node.name, scope);
        if (isShape(found) || found === EXTERNAL) return found;
        const entry = scope.module.imports.get(node.name);
        const source = entry && this.#moduleOf(entry.source, scope.module);
        const value = source && this.#exportedValue(source, entry.name, new Set());
        // Not declared anywhere in the project: a global such as `JSON`.
        return value ? this.#written(value) : found || entry ? null : EXTERNAL;
      }
      case AST_NODE_TYPES.MemberExpression: {
        const base = this.typeOf(node.object, scope);
        if (!isShape(base)) {
          const found = this.#resolve(node, scope);
          return isShape(found) || found === EXTERNAL ? found : base;
        }
        const name = keyName(node.property, node.computed);
        for (const shape of [base, ...this.parentsOf(base)]) {
          const field = name === null ? undefined : shape.fields.get(name);
          if (field) return this.#written(field);
        }
        return null;
      }
      case AST_NODE_TYPES.NewExpression: {
        const found = this.#resolve(node.callee, scope);
        return isShape(found) ? found : EXTERNAL;
      }
      case AST_NODE_TYPES.CallExpression: {
        const target = this.targets(node, scope)[0];
        if (target) return this.#returned(target);
        const callee = unwrap(node.callee);
        if (callee.type === AST_NODE_TYPES.MemberExpression) {
          return this.typeOf(callee.object, scope) === EXTERNAL ? EXTERNAL : null;
        }
        return callee.type === AST_NODE_TYPES.Identifier && !this.isVariable(callee.name, scope)
          ? EXTERNAL
          : null;
      }
      case AST_NODE_TYPES.LogicalExpression:
      case AST_NODE_TYPES.ConditionalExpression:
        return null;
      default:
        return EXTERNAL; // a literal, a template, arithmetic
    }
  }

  #returned(func: Func): Type {
    const node = func.node as FunctionNode;
    if (node.returnType) {
      return this.#annotation(node.returnType.typeAnnotation, func.parent ?? func);
    }
    if (node.body.type !== AST_NODE_TYPES.BlockStatement) return this.typeOf(node.body, func);
    const last = node.body.body.at(-1);
    return last?.type === AST_NODE_TYPES.ReturnStatement && last.argument
      ? this.typeOf(last.argument, func)
      : null;
  }

  /** The project functions a call or a `new` runs. Empty when the code does not say. */
  targets(node: TSESTree.CallExpression | TSESTree.NewExpression, scope: Func): Func[] {
    const callee = unwrap(node.callee);
    if (callee.type === AST_NODE_TYPES.Super || node.type === AST_NODE_TYPES.NewExpression) {
      const self = callee.type === AST_NODE_TYPES.Super ? this.thisOf(scope) : null;
      const found = self ? this.parentsOf(self)[0] : this.#resolve(callee, scope);
      return isShape(found ?? null) ? this.#constructorOf(found as Shape) : [];
    }
    return this.reference(callee, scope);
  }

  #constructorOf(shape: Shape): Func[] {
    const seen = new Set<Shape>();
    for (
      let current: Shape | undefined = shape;
      current && !seen.has(current);
      current = this.parentsOf(current)[0]
    ) {
      seen.add(current);
      const own = current.methods.get("constructor");
      if (own) return [own];
    }
    return [];
  }

  /** The project functions a name or `object.method` stands for. */
  reference(node: TSESTree.Node, scope: Func): Func[] {
    if (node.type === AST_NODE_TYPES.MemberExpression) {
      const name = keyName(node.property, node.computed);
      if (name === null) return [];
      if (node.object.type === AST_NODE_TYPES.Super) {
        const self = this.thisOf(scope);
        const base = self && this.parentsOf(self)[0];
        return base ? this.methods({ ...base, children: [] }, name) : [];
      }
      const base = this.typeOf(node.object, scope);
      if (isShape(base)) return this.methods(base, name);
    }
    const found = this.#resolve(node, scope);
    return isFunc(found) ? [found] : [];
  }
}
