import { AST_NODE_TYPES, TSESLint, type TSESTree } from "@typescript-eslint/utils";
import type { ResolvedSettings } from "./settings.js";
import { normalizeName } from "./settings.js";

type Variable = TSESLint.Scope.Variable;
type FunctionLike = TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression;

/**
 * Code that runs because an error was caught: a `catch` clause, or the callback of a promise `.catch(...)`.
 */
export interface Handler {
  /** The `catch` clause or the callback function, where problems about the handler as a whole are reported. */
  node: TSESTree.CatchClause | FunctionLike;
  kind: "catch" | "promise";
  /** The handler's body: a block, or the expression of an arrow callback. */
  body: TSESTree.Node;
  /** The error's binding, if any. */
  param: TSESTree.Node | null;
  /** The error's name, when it is bound to a plain identifier. */
  name: string | null;
  /** The variables the binding declares (one for an identifier, several for a destructuring pattern). */
  variables: Variable[];
}

const FUNCTION_TYPES: ReadonlySet<string> = new Set([
  AST_NODE_TYPES.ArrowFunctionExpression,
  AST_NODE_TYPES.FunctionExpression,
  AST_NODE_TYPES.FunctionDeclaration,
]);

export interface WalkOptions {
  /** Do not enter nested functions: code in them does not run as part of the handler. */
  skipFunctions?: boolean;
  /** Do not enter nested `catch` clauses: they are handlers of their own. */
  skipCatch?: boolean;
}

function isNode(value: unknown): value is TSESTree.Node {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { type?: unknown }).type === "string"
  );
}

/** A node below a handler's body, and whether it sits in a nested function or a nested `catch` clause. */
interface Descendant {
  node: TSESTree.Node;
  inFunction: boolean;
  inCatch: boolean;
}

/**
 * Every node below `root`, computed once per root and shared by every rule in the lint run (the rules visit the
 * same handler bodies).
 */
const descendantsCache = new WeakMap<TSESTree.Node, Descendant[]>();

function descendants(root: TSESTree.Node): Descendant[] {
  let found = descendantsCache.get(root);
  if (found) return found;
  found = [];
  const stack: Descendant[] = [{ node: root, inFunction: false, inCatch: false }];
  while (stack.length > 0) {
    const entry = stack.pop()!;
    found.push(entry);
    const { node } = entry;
    for (const key in node) {
      if (key === "parent" || key === "loc" || key === "range") continue;
      const value = (node as unknown as Record<string, unknown>)[key];
      const children: unknown[] = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (!isNode(child)) continue;
        stack.push({
          node: child,
          inFunction: entry.inFunction || FUNCTION_TYPES.has(child.type),
          inCatch: entry.inCatch || child.type === AST_NODE_TYPES.CatchClause,
        });
      }
    }
  }
  descendantsCache.set(root, found);
  return found;
}

/** Every node below `root` (`root` included) that matches, optionally outside nested functions and `catch` clauses. */
export function find<T extends TSESTree.Node>(
  root: TSESTree.Node,
  predicate: (node: TSESTree.Node) => node is T,
  options: WalkOptions = {},
): T[] {
  const found: T[] = [];
  for (const { node, inFunction, inCatch } of descendants(root)) {
    if (options.skipFunctions && inFunction) continue;
    if (options.skipCatch && inCatch) continue;
    if (predicate(node)) found.push(node);
  }
  return found;
}

export const isThrow = (node: TSESTree.Node): node is TSESTree.ThrowStatement =>
  node.type === AST_NODE_TYPES.ThrowStatement;

export const isCall = (node: TSESTree.Node): node is TSESTree.CallExpression =>
  node.type === AST_NODE_TYPES.CallExpression;

/** Whether the handler throws, outside nested functions. */
export function containsThrow(handler: Handler): boolean {
  return find(handler.body, isThrow, { skipFunctions: true }).length > 0;
}

/** Whether the handler's body has no code at all (comments do not count). */
export function isEmptyHandler(handler: Handler): boolean {
  return handler.body.type === AST_NODE_TYPES.BlockStatement && handler.body.body.length === 0;
}

/** Whether the caught error is read anywhere in the handler. */
export function usesError(handler: Handler): boolean {
  return handler.variables.some((variable) => variable.references.length > 0);
}

/** The identifiers in the handler that read the caught error (only for a plain identifier binding). */
export function errorReferences(handler: Handler): TSESTree.Identifier[] {
  if (handler.name === null) return [];
  return handler.variables.flatMap((variable) =>
    variable.references.map((ref) => ref.identifier as TSESTree.Identifier),
  );
}

export function within(inner: TSESTree.Node, outer: TSESTree.Node): boolean {
  return inner.range[0] >= outer.range[0] && inner.range[1] <= outer.range[1];
}

export function isErrorIdentifier(
  node: TSESTree.Node | null | undefined,
  handler: Handler,
): boolean {
  return (
    handler.name !== null && node?.type === AST_NODE_TYPES.Identifier && node.name === handler.name
  );
}

/** The callback of `promise.catch(callback)`, if it is written inline. */
function promiseCatchCallback(call: TSESTree.CallExpression): FunctionLike | null {
  const { callee } = call;
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    callee.computed ||
    callee.property.type !== AST_NODE_TYPES.Identifier ||
    callee.property.name !== "catch"
  ) {
    return null;
  }
  const callback = call.arguments[0];
  return callback?.type === AST_NODE_TYPES.ArrowFunctionExpression ||
    callback?.type === AST_NODE_TYPES.FunctionExpression
    ? callback
    : null;
}

function bindingName(param: TSESTree.Node | null | undefined): string | null {
  return param?.type === AST_NODE_TYPES.Identifier ? param.name : null;
}

export interface HandlerOptions {
  /** Also visit promise `.catch(callback)` callbacks. */
  promises?: boolean;
}

/** Rule listeners that call `onHandler` for every `catch` clause and, optionally, every promise `.catch` callback. */
export function handlerListeners(
  context: Readonly<TSESLint.RuleContext<string, readonly unknown[]>>,
  onHandler: (handler: Handler) => void,
  options: HandlerOptions = {},
): TSESLint.RuleListener {
  const { sourceCode } = context;
  const listeners: TSESLint.RuleListener = {
    CatchClause(node) {
      onHandler({
        node,
        kind: "catch",
        body: node.body,
        param: node.param,
        name: bindingName(node.param),
        variables: node.param ? [...sourceCode.getDeclaredVariables(node)] : [],
      });
    },
  };
  if (options.promises) {
    listeners.CallExpression = (call) => {
      const callback = promiseCatchCallback(call);
      if (!callback) return;
      const param = callback.params[0] ?? null;
      onHandler({
        node: callback,
        kind: "promise",
        body: callback.body,
        param,
        name: bindingName(param),
        variables: sourceCode
          .getDeclaredVariables(callback)
          .filter((variable) =>
            variable.defs.some((def) => def.type === TSESLint.Scope.DefinitionType.Parameter),
          ),
      });
    };
  }
  return listeners;
}

/** The last name of an object expression: `logger`, `this.logger`, `this.#log` and `ctx.log` give the last part. */
function lastName(node: TSESTree.Node): string | null {
  if (node.type === AST_NODE_TYPES.Identifier) return node.name;
  if (node.type === AST_NODE_TYPES.MemberExpression && !node.computed) {
    return node.property.name;
  }
  return null;
}

/** Whether a call writes a log entry: `<logger>.<method>(...)` with names from the settings. */
export function isLogCall(call: TSESTree.CallExpression, settings: ResolvedSettings): boolean {
  const { callee } = call;
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    callee.computed ||
    callee.property.type !== AST_NODE_TYPES.Identifier ||
    !settings.logMethods.has(callee.property.name)
  ) {
    return false;
  }
  const name = lastName(callee.object);
  return name !== null && settings.loggers.has(normalizeName(name));
}

/** `a.b.c` for a chain of plain member accesses, `null` for anything else. */
export function dottedName(node: TSESTree.Node): string | null {
  if (node.type === AST_NODE_TYPES.Identifier) return node.name;
  if (
    node.type === AST_NODE_TYPES.MemberExpression &&
    !node.computed &&
    node.property.type === AST_NODE_TYPES.Identifier
  ) {
    const object = dottedName(node.object);
    return object === null ? null : `${object}.${node.property.name}`;
  }
  return null;
}
