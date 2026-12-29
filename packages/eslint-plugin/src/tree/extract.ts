import { AST_NODE_TYPES, type TSESLint, type TSESTree } from "@typescript-eslint/utils";
import * as parser from "@typescript-eslint/parser";
import { ESLint, Linter } from "eslint";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import plugin from "../index.js";
import { isLogCall } from "../utils/handlers.js";
import { getSettings, type ResolvedSettings } from "../utils/settings.js";
import {
  childrenOf,
  EXTERNAL,
  isFunctionNode,
  keyName,
  Project,
  unwrap,
  type Func,
  type FunctionNode,
} from "./symbols.js";

/*
 * Reads the error graph of a project: who calls whom, what is thrown, and who catches it. The graph's format is
 * documented in tools/error-tree/README.md; every language's `erv-tree` writes the same.
 */

export interface Clause {
  line: number;
  types: string[];
  logs: number[];
  rethrows: number[];
  uses: boolean;
  filter: boolean;
}

interface Raise {
  line: number;
  col: number;
  error: string;
  text: string;
  guards: number[];
  in: [number, number] | null;
}

/** One call in the source, resolved or not. The notes can link any of them. */
export interface Site {
  line: number;
  col: number;
  text: string;
  guards: number[];
  to: string[];
  candidates: string[];
  /** Whether the call may lead into the project although the parser could not follow it. */
  open: boolean;
  why?: string;
}

export interface Facts {
  func: Func;
  sites: Site[];
  raises: Raise[];
  tries: { line: number; catches: Clause[] }[];
  problems: { line: number; rule: string; message: string }[];
}

const SOURCE = /\.[cm]?[jt]sx?$/;
const NOT_SOURCE = /\.d\.[cm]?ts$/;
const TEST_FOLDER = /(^|\/)__tests__\//;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SKIPPED = new Set(["node_modules", "dist", "build", "coverage", "out"]);
const TEXT_LIMIT = 160;
const PREFIX = "error-visibility/";

/** The files to read. Tests found in a folder are left out: they would show up as entry points. */
export function sourceFiles(paths: readonly string[]): string[] {
  const found = new Set<string>();
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name) && !entry.name.startsWith(".")) walk(full);
      } else if (SOURCE.test(entry.name) && !NOT_SOURCE.test(entry.name)) {
        const slashed = full.split(path.sep).join("/");
        if (!TEST_FOLDER.test(slashed) && !TEST_FILE.test(slashed)) found.add(full);
      }
    }
  };
  for (const given of paths.map((item) => path.resolve(item))) {
    if (statSync(given).isDirectory()) walk(given);
    else found.add(given);
  }
  return [...found].sort();
}

/** `settings.errorVisibility` from the project's own ESLint config, so its logger names count. */
async function projectSettings(root: string, file: string): Promise<Record<string, unknown>> {
  try {
    const config = (await new ESLint({ cwd: root }).calculateConfigForFile(file)) as
      { settings?: Record<string, unknown> } | undefined;
    return config?.settings ?? {};
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    console.error(`erv-tree: using the default logger names, no ESLint config to read (${reason})`);
    return {};
  }
}

type Guard = { index: number; promise: boolean };
type Inside = { at: [number, number]; name: string | null };
interface Part {
  line: number;
  types: string[];
  statements: TSESTree.Node[];
}

/** `X` and `Y` for `error instanceof X || error instanceof Y`; null for any other test. */
function instanceTypes(test: TSESTree.Node, name: string): string[] | null {
  if (test.type === AST_NODE_TYPES.LogicalExpression && test.operator === "||") {
    const left = instanceTypes(test.left, name);
    const right = instanceTypes(test.right, name);
    return left && right && [...left, ...right];
  }
  if (
    test.type === AST_NODE_TYPES.BinaryExpression &&
    test.operator === "instanceof" &&
    test.left.type === AST_NODE_TYPES.Identifier &&
    test.left.name === name
  ) {
    return [errorName(test.right)];
  }
  return null;
}

const statementsOf = (node: TSESTree.Node): TSESTree.Node[] =>
  node.type === AST_NODE_TYPES.BlockStatement ? node.body : [node];

function exits(statements: TSESTree.Node[]): boolean {
  const last = statements.at(-1);
  return (
    last?.type === AST_NODE_TYPES.ReturnStatement || last?.type === AST_NODE_TYPES.ThrowStatement
  );
}

/**
 * JavaScript has one `catch` for every type, and handlers tell errors apart with `instanceof`. A top-level `if`
 * that leaves the handler for some types is a clause of its own, as `catch (X)` is in other languages.
 */
function splitHandler(body: TSESTree.Node, name: string | null, line: number): Part[] {
  const rest: Part = { line, types: [], statements: [] };
  const parts: Part[] = [];
  const statements = statementsOf(body);
  statements.forEach((statement, index) => {
    if (statement.type !== AST_NODE_TYPES.IfStatement || name === null)
      return void rest.statements.push(statement);
    const { test, consequent, alternate } = statement;
    const start = statement.loc.start.line;
    const types = instanceTypes(test, name);
    const block = statementsOf(consequent);
    if (types && (exits(block) || (alternate && index === statements.length - 1))) {
      parts.push({ line: start, types, statements: block });
      if (alternate) rest.statements.push(alternate);
      return;
    }
    const others =
      test.type === AST_NODE_TYPES.UnaryExpression && test.operator === "!"
        ? instanceTypes(test.argument, name)
        : null;
    if (others && exits(block) && !alternate) {
      // `if (!(error instanceof X)) throw error;`: what follows is the handler of X.
      const tail = splitHandler(
        { ...(body as TSESTree.BlockStatement), body: statements.slice(index + 1) as never },
        name,
        start,
      );
      for (const part of tail) {
        parts.push(part.types.length > 0 ? part : { ...part, types: others });
      }
      rest.statements.push(...block);
      statements.length = index + 1;
      return;
    }
    rest.statements.push(statement);
  });
  return [...parts, rest];
}

function errorName(node: TSESTree.Node): string {
  const inner = unwrap(node);
  if (inner.type === AST_NODE_TYPES.Identifier) return inner.name;
  if (inner.type === AST_NODE_TYPES.MemberExpression)
    return keyName(inner.property) ?? "unknown error";
  if (inner.type === AST_NODE_TYPES.NewExpression || inner.type === AST_NODE_TYPES.CallExpression) {
    return errorName(inner.callee);
  }
  return "unknown error";
}

function mentions(nodes: TSESTree.Node[], name: string): boolean {
  return nodes.some((node) => {
    if (node.type === AST_NODE_TYPES.Identifier && node.name === name) return true;
    if (node.type === AST_NODE_TYPES.MemberExpression && !node.computed)
      return mentions([node.object], name);
    if (node.type === AST_NODE_TYPES.Property && !node.computed)
      return mentions([node.value], name);
    return mentions(childrenOf(node), name);
  });
}

/** Walks one function's own code, tracking the handlers around each node. */
class Reader {
  /** The handlers that see an error thrown here, innermost first. */
  #guards: Guard[] = [];
  #inside: Inside | null = null;
  readonly #awaited = new Set<TSESTree.Node>();
  readonly #project: Project;
  readonly #facts: Facts;
  readonly #settings: ResolvedSettings;

  constructor(project: Project, facts: Facts, settings: ResolvedSettings) {
    this.#project = project;
    this.#facts = facts;
    this.#settings = settings;
  }

  read(): void {
    const { node } = this.#facts.func;
    if (node.type !== AST_NODE_TYPES.Program) node.params.forEach((param) => this.#visit(param));
    (node.type === AST_NODE_TYPES.Program ? node.body : [node.body]).forEach((child) =>
      this.#visit(child),
    );
  }

  #visit(node: TSESTree.Node): void {
    if (isFunctionNode(node) && this.#project.named.has(node)) return;
    switch (node.type) {
      case AST_NODE_TYPES.TryStatement:
        return this.#try(node);
      case AST_NODE_TYPES.ThrowStatement:
        this.#raise(node, node.argument);
        return this.#visit(node.argument);
      case AST_NODE_TYPES.AwaitExpression:
        this.#markAwaited(node.argument);
        break;
      case AST_NODE_TYPES.CallExpression:
      case AST_NODE_TYPES.NewExpression:
        return this.#call(node);
    }
    childrenOf(node).forEach((child) => this.#visit(child));
  }

  #within(guards: Guard[], inside: Inside | null, nodes: TSESTree.Node[]): void {
    const before = [this.#guards, this.#inside] as const;
    this.#guards = guards;
    this.#inside = inside;
    nodes.forEach((node) => this.#visit(node));
    [this.#guards, this.#inside] = before;
  }

  #try(node: TSESTree.TryStatement): void {
    const outer = this.#guards;
    const { handler } = node;
    if (handler) {
      const index = this.#handler(node.loc.start.line, handler.param, handler.body, handler);
      this.#within([{ index, promise: false }, ...outer], this.#inside, [node.block]);
    } else this.#visit(node.block);
    if (node.finalizer) this.#visit(node.finalizer);
  }

  /** Records a handler and reads its body. Returns its index in `tries`. */
  #handler(
    line: number,
    param: TSESTree.Node | null | undefined,
    body: TSESTree.Node,
    at: TSESTree.Node,
  ): number {
    const { tries } = this.#facts;
    const index = tries.length;
    const name = param?.type === AST_NODE_TYPES.Identifier ? param.name : null;
    const parts = splitHandler(body, name, at.loc.start.line);
    const catches = parts.map((part): Clause => {
      const logs: number[] = [];
      const collect = (node: TSESTree.Node): void => {
        if (node.type === AST_NODE_TYPES.CallExpression && isLogCall(node, this.#settings)) {
          logs.push(node.loc.start.line);
        }
        if (node.type !== AST_NODE_TYPES.CatchClause) childrenOf(node).forEach(collect);
      };
      part.statements.forEach(collect);
      const uses =
        name === null
          ? (param ?? null) !== null
          : part.types.length > 0 || mentions(part.statements, name);
      return { line: part.line, types: part.types, logs, rethrows: [], uses, filter: false };
    });
    tries.push({ line, catches });
    parts.forEach((part, position) =>
      this.#within(this.#guards, { at: [index, position], name }, part.statements),
    );
    return index;
  }

  #raise(node: TSESTree.Node, thrown: TSESTree.Node): void {
    const inside = this.#inside;
    const value = unwrap(thrown);
    if (inside && value.type === AST_NODE_TYPES.Identifier && value.name === inside.name) {
      const [block, clause] = inside.at;
      this.#facts.tries[block]!.catches[clause]!.rethrows.push(node.loc.start.line);
      return;
    }
    this.#facts.raises.push({
      line: node.loc.start.line,
      col: node.loc.start.column + 1,
      error: errorName(value),
      text: this.#facts.func.module.lines[node.loc.start.line - 1]!.trim().slice(0, TEXT_LIMIT),
      guards: this.#guards.map((guard) => guard.index),
      in: inside?.at ?? null,
    });
  }

  /** `await f()`, `await f().catch(...)` and `await Promise.all([f(), g()])` wait for f. */
  #markAwaited(node: TSESTree.Node): void {
    const inner = unwrap(node);
    this.#awaited.add(inner);
    if (
      inner.type !== AST_NODE_TYPES.CallExpression ||
      inner.callee.type !== AST_NODE_TYPES.MemberExpression
    )
      return;
    const method = keyName(inner.callee.property);
    if (method === "catch" || method === "then" || method === "finally") {
      this.#markAwaited(inner.callee.object);
    } else if (
      inner.callee.object.type === AST_NODE_TYPES.Identifier &&
      inner.callee.object.name === "Promise"
    ) {
      const [first] = inner.arguments;
      if (first?.type === AST_NODE_TYPES.ArrayExpression) {
        first.elements.forEach((element) => element && this.#markAwaited(element));
      }
    }
  }

  #call(node: TSESTree.CallExpression | TSESTree.NewExpression): void {
    const callee = unwrap(node.callee);
    const method =
      callee.type === AST_NODE_TYPES.MemberExpression ? keyName(callee.property) : null;
    if (
      callee.type === AST_NODE_TYPES.MemberExpression &&
      method === "catch" &&
      node.arguments[0]
    ) {
      const callback = unwrap(node.arguments[0]);
      const index = isFunctionNode(callback)
        ? this.#handler(callee.property.loc.start.line, callback.params[0], callback.body, callback)
        : this.#handlerByName(callback);
      this.#within([{ index, promise: true }, ...this.#guards], this.#inside, [callee.object]);
      return;
    }
    if (
      callee.type === AST_NODE_TYPES.MemberExpression &&
      method === "reject" &&
      callee.object.type === AST_NODE_TYPES.Identifier &&
      callee.object.name === "Promise" &&
      node.arguments[0]
    ) {
      this.#raise(node, node.arguments[0]);
    }
    this.#facts.sites.push(this.#site(node, callee));
    childrenOf(node).forEach((child) => this.#visit(child));
  }

  /** `.catch(report)`: the handler is another function, which gets the error. */
  #handlerByName(callback: TSESTree.Node): number {
    const line = callback.loc.start.line;
    const clause = { line, types: [], logs: [], rethrows: [], uses: true, filter: false };
    this.#facts.tries.push({ line, catches: [clause] });
    const to = this.#project.reference(callback, this.#facts.func).map((func) => func.id);
    this.#facts.sites.push({
      line,
      col: callback.loc.start.column + 1,
      text: this.#text(callback),
      guards: this.#guards.map((guard) => guard.index),
      to,
      candidates: [],
      open: to.length === 0,
    });
    return this.#facts.tries.length - 1;
  }

  #text(node: TSESTree.Node): string {
    const { lines } = this.#facts.func.module;
    const { start, end } = node.loc;
    const text =
      start.line === end.line
        ? lines[start.line - 1]!.slice(start.column, end.column)
        : `...${lines[end.line - 1]!.slice(0, end.column).trim()}`;
    return text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}...` : text;
  }

  #site(node: TSESTree.CallExpression | TSESTree.NewExpression, callee: TSESTree.Node): Site {
    const project = this.#project;
    const scope = this.#facts.func;
    const targets = project.targets(node, scope);
    let candidates: string[] = [];
    let open = false;
    if (targets.length === 0 && node.type === AST_NODE_TYPES.CallExpression) {
      if (callee.type === AST_NODE_TYPES.MemberExpression) {
        const name = keyName(callee.property, callee.computed);
        if (name && project.typeOf(callee.object, scope) !== EXTERNAL) {
          candidates = project.shapes.flatMap((shape) => shape.methods.get(name)?.id ?? []);
          open = candidates.length > 0;
        }
      } else if (callee.type === AST_NODE_TYPES.Identifier) {
        // A call of a parameter or a variable: a callback, a handler taken from a table.
        open = project.isVariable(callee.name, scope);
      }
    }
    // An async function that nobody waits for rejects later, outside the `try` around the call.
    const detached =
      targets.length > 0 &&
      targets.every((target) => (target.node as FunctionNode).async) &&
      !this.#awaited.has(node);
    const end = callee.type === AST_NODE_TYPES.MemberExpression ? callee.property.loc : callee.loc;
    return {
      line: end.start.line,
      col: end.start.line === node.loc.start.line ? node.loc.start.column + 1 : 1,
      text: this.#text(callee),
      guards: this.#guards
        .filter((guard) => guard.promise || !detached)
        .map((guard) => guard.index),
      to: targets.map((target) => target.id),
      candidates,
      open,
    };
  }
}

/** Parse every file and read the facts of every function. Broken files are named on stderr. */
export async function readProject(
  paths: readonly string[],
  root: string,
): Promise<{ project: Project; facts: Facts[] }> {
  const project = new Project();
  const files = sourceFiles(paths);
  const raw = files[0] ? await projectSettings(root, files[0]) : {};
  const settings = getSettings({ settings: raw } as Parameters<typeof getSettings>[0]);
  const linter = new Linter();
  const messages = new Map<string, Linter.LintMessage[]>();
  const config = {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    languageOptions: { parser: parser },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { "error-visibility": plugin as unknown as ESLint.Plugin },
    rules: Object.fromEntries(Object.keys(plugin.rules).map((rule) => [PREFIX + rule, "warn"])),
    settings: { errorVisibility: raw["errorVisibility"] ?? {} },
  } as Linter.Config;
  for (const full of files) {
    const file = path.relative(root, full).split(path.sep).join("/");
    // A bare name keeps files outside the working folder lintable; the extension picks JSX and types.
    const found = linter.verify(readFileSync(full, "utf8"), [config], path.basename(full));
    const fatal = found.find((message) => message.fatal);
    if (fatal) {
      console.error(`erv-tree: skipped ${file}:${fatal.line}: ${fatal.message}`);
      continue;
    }
    const code = linter.getSourceCode() as unknown as TSESLint.SourceCode;
    project.add(file, code.ast, code.lines);
    messages.set(file, found);
  }
  project.link();

  const facts = project.functions.map((func): Facts => {
    const item: Facts = { func, sites: [], raises: [], tries: [], problems: [] };
    new Reader(project, item, settings).read();
    return item;
  });
  for (const [file, found] of messages) {
    const owners = facts.filter((item) => item.func.module.file === file);
    for (const { ruleId, line, message } of found) {
      if (!ruleId?.startsWith(PREFIX)) continue;
      // Functions come outermost first, so the last one that holds the line is the innermost.
      const owner = owners.findLast(
        ({ func: { node } }) =>
          node.type === AST_NODE_TYPES.Program ||
          (node.loc.start.line <= line && line <= node.loc.end.line),
      );
      owner!.problems.push({ line, rule: ruleId.slice(PREFIX.length), message });
    }
  }
  return { project, facts };
}

/** Only the functions an `error` can pass through: those that throw it, and their callers. */
export function prune(facts: Facts[], error: string): Facts[] {
  const callers = new Map<string, string[]>();
  for (const item of facts) {
    for (const target of item.sites.flatMap((site) => site.to)) {
      callers.set(target, [...(callers.get(target) ?? []), item.func.id]);
    }
  }
  const keep = new Set<string>();
  const queue = facts
    .filter((item) => item.raises.some((raise) => raise.error === error))
    .map((item) => item.func.id);
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (keep.has(id)) continue;
    keep.add(id);
    queue.push(...(callers.get(id) ?? []));
  }
  return facts.filter((item) => keep.has(item.func.id));
}

const BUILT_IN = new Set([
  "AggregateError",
  "DOMException",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
]);

/** The base classes of every error the graph names, so a handler can be matched. */
function errorBases(project: Project, facts: Facts[]): Record<string, { bases: string[] }> {
  const errors: Record<string, { bases: string[] }> = {};
  const queue = facts.flatMap((item) => item.raises.map((raise) => raise.error));
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (name in errors) continue;
    const shape = project.shapes.find((item) => item.name.split(".").at(-1) === name);
    const parent = shape?.parents[0];
    const bases = parent ? [errorName(parent)] : BUILT_IN.has(name) ? ["Error"] : [];
    if (bases.length === 0) continue;
    errors[name] = { bases };
    queue.push(...bases);
  }
  return errors;
}

export function buildGraph(
  project: Project,
  facts: Facts[],
  name: string,
  error: string | undefined,
) {
  const kept = error === undefined ? facts : prune(facts, error);
  const ids = new Set(kept.map((item) => item.func.id));
  const into = (site: Site): string[] => [...new Set(site.to)].filter((id) => ids.has(id));
  return {
    version: 1,
    language: "typescript",
    name,
    functions: kept.map(({ func, sites, raises, tries, problems }) => {
      const top = func.node.type === AST_NODE_TYPES.Program;
      return {
        id: func.id,
        name: func.name,
        file: func.module.file,
        line: top ? 1 : func.node.loc.start.line,
        col: top ? 1 : func.node.loc.start.column + 1,
        endLine: top ? func.module.lines.length : func.node.loc.end.line,
        entry: top,
        calls: sites
          .filter((site) => into(site).length > 0)
          .map(({ line, col, text, guards, why, ...site }) => ({
            line,
            col,
            text,
            to: into(site as Site),
            guards,
            ...(why === undefined ? {} : { why }),
          })),
        raises,
        tries,
        problems,
      };
    }),
    errors: errorBases(project, kept),
    unresolved: kept.flatMap(({ func, sites }) =>
      sites
        .filter((site) => site.open && site.to.length === 0)
        .map(({ line, text, candidates }) => ({ from: func.id, line, text, candidates })),
    ),
  };
}
