import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildForest,
  ideUrl,
  isA,
  layoutForest,
  MAX_NODES,
  nodesOfStory,
  storyOf,
  swallowingHandlers,
} from "./model.js";

const clause = (types, extra = {}) => ({
  line: 90,
  types,
  logs: [],
  rethrows: [],
  uses: true,
  filter: false,
  ...extra,
});
const block = (...catches) => ({ line: 80, catches });
const raise = (error, extra = {}) => ({
  line: 5,
  col: 1,
  error,
  text: "",
  guards: [],
  in: null,
  ...extra,
});
const call = (to, extra = {}) => ({
  line: 3,
  col: 1,
  text: to,
  to: [`app#${to}`],
  guards: [],
  ...extra,
});
const fn = (name, extra = {}) => ({
  id: `app#${name}`,
  name,
  file: "app",
  line: 1,
  col: 1,
  endLine: 9,
  calls: [],
  raises: [],
  tries: [],
  problems: [],
  ...extra,
});
const graphOf = (...functions) => ({
  language: "python",
  functions,
  errors: { PaymentError: { bases: ["AppError"] }, AppError: { bases: ["Exception"] } },
  unresolved: [],
});
const only = (graph) => {
  const forest = buildForest(graph);
  const node = forest.nodes.find((item) => item.kind === "raise");
  return { forest, node, story: storyOf(graph, node) };
};
const types = (story) => story.steps.map((step) => step.type);

test("a tree starts at the entry points and leaves out what cannot fail", () => {
  const graph = graphOf(
    fn("main", { calls: [call("pay"), call("log")] }),
    fn("pay", { raises: [raise("PaymentError")] }),
    fn("log"),
  );
  const { forest } = only(graph);
  assert.deepEqual(
    forest.roots.map((root) => root.fn.name),
    ["main"],
  );
  assert.deepEqual(
    forest.nodes.map((node) => node.kind),
    ["fn", "fn", "raise"],
  );
});

test("a function called from two places appears under both", () => {
  const graph = graphOf(
    fn("a", { calls: [call("pay")] }),
    fn("b", { calls: [call("pay")] }),
    fn("pay", { raises: [raise("PaymentError")] }),
  );
  assert.equal(buildForest(graph).nodes.filter((node) => node.kind === "raise").length, 2);
});

test("recursion stops at the repeated call, and a cycle without an entry point still shows", () => {
  const graph = graphOf(
    fn("a", { calls: [call("b")], raises: [raise("PaymentError")] }),
    fn("b", { calls: [call("a")] }),
  );
  const { roots, nodes } = buildForest(graph);
  assert.deepEqual(
    roots.map((root) => root.fn.name),
    ["a"],
  );
  assert.equal(nodes.filter((node) => node.recursion).length, 1);
});

test("a tree that repeats too much stops growing and says so", () => {
  const names = Array.from({ length: 12 }, (_, index) => `f${index}`);
  const graph = graphOf(
    ...names.map((name, index) =>
      index === 11
        ? fn(name, { raises: [raise("PaymentError")] })
        : fn(name, { calls: [call(names[index + 1]), call(names[index + 1])] }),
    ),
  );
  const forest = buildForest(graph);
  assert.equal(forest.truncated, true);
  assert.ok(forest.nodes.length <= MAX_NODES + 1);
});

test("an error nobody catches ends uncaught at the entry point", () => {
  const { story } = only(
    graphOf(fn("main", { calls: [call("pay")] }), fn("pay", { raises: [raise("PaymentError")] })),
  );
  assert.deepEqual(types(story), ["call", "call", "raise", "pass", "uncaught"]);
  assert.equal(story.outcome, "uncaught");
  assert.match(story.steps[3].caption, /goes up to main, line 3/);
});

test("a handler catches a subclass, and passes over handlers of other types", () => {
  const { story } = only(
    graphOf(
      fn("main", {
        tries: [block(clause(["ValueError"]), clause(["AppError"], { logs: [92] }))],
        calls: [call("pay", { guards: [0] })],
      }),
      fn("pay", { raises: [raise("PaymentError")] }),
    ),
  );
  assert.equal(story.outcome, "handled");
  assert.match(story.steps.at(-1).caption, /except AppError.*It can log the error \(line 92\)/);
});

test("a rethrow continues to the outer handler", () => {
  const { story } = only(
    graphOf(
      fn("main", {
        tries: [block(clause([])), block(clause(["AppError"], { rethrows: [95] }))],
        calls: [call("pay", { guards: [1, 0] })],
      }),
      fn("pay", { raises: [raise("PaymentError")] }),
    ),
  );
  assert.deepEqual(types(story), ["call", "call", "raise", "pass", "rethrow", "handled"]);
});

test("a wrapped error goes on as the new one, and both raises are drawn", () => {
  const graph = graphOf(
    fn("main", {
      tries: [block(clause(["PaymentError"], { uses: false }))],
      calls: [call("pay", { guards: [0] })],
    }),
    fn("pay", {
      tries: [block(clause(["TimeoutError"]))],
      raises: [
        raise("TimeoutError", { guards: [0] }),
        raise("PaymentError", { line: 7, in: [0, 0] }),
      ],
    }),
  );
  const { node, story } = only(graph);
  assert.deepEqual(types(story), ["call", "call", "raise", "wrap", "pass", "swallowed"]);
  assert.deepEqual(story.errors, ["TimeoutError", "PaymentError"]);
  assert.equal([...nodesOfStory(node, story)].filter((item) => item.kind === "raise").length, 2);
});

test("a handler that drops the error is listed; one that wraps, rethrows or uses it is not", () => {
  const graph = graphOf(
    fn("a", { tries: [block(clause([], { uses: false }))] }),
    fn("b", { tries: [block(clause([], { uses: false, rethrows: [4] }), clause([]))] }),
    fn("c", {
      tries: [block(clause([], { uses: false }))],
      raises: [raise("PaymentError", { in: [0, 0] })],
    }),
  );
  assert.deepEqual(
    swallowingHandlers(graph).map((item) => item.fn.name),
    ["a"],
  );
});

test("notes explain the functions on the way", () => {
  const graph = graphOf(fn("pay", { raises: [raise("PaymentError")] }));
  graph.notes = { functions: { "app#pay": "Charges the card." } };
  assert.equal(only(graph).story.steps[0].note, "Charges the card.");
});

test("class cycles do not hang the type check", () => {
  const graph = { errors: { A: { bases: ["B"] }, B: { bases: ["A"] } } };
  assert.equal(isA(graph, "A", "C"), false);
});

test("the layout keeps siblings apart and parents above the middle of their children", () => {
  const leaf = (w) => ({ w, kids: [] });
  const root = { w: 300, kids: [leaf(100), leaf(100)] };
  const other = leaf(50);
  const { spots, width, height } = layoutForest(
    [root, other],
    (node) => node.kids,
    (node) => ({ w: node.w, h: 40 }),
    20,
    30,
  );
  const [a, b] = root.kids.map((kid) => spots.get(kid));
  assert.equal(b.x - a.x, 120);
  assert.equal(spots.get(root).x, (a.x + b.x) / 2);
  assert.equal(spots.get(root).x - 150, 0);
  assert.ok(spots.get(other).x - 25 >= 300 + 20);
  assert.equal(a.y, 70);
  assert.equal(height, 110);
  assert.ok(width >= spots.get(other).x + 25);
});

test("links open the file at the line in each editor", () => {
  assert.equal(
    ideUrl("vscode", "/Users/me/my app/", "src/a#b.py", 7, 3),
    "vscode://file/Users/me/my%20app/src/a%23b.py:7:3",
  );
  assert.equal(
    ideUrl("cursor", "C:\\code\\app", "src/a.cs", 7),
    "cursor://file/C:/code/app/src/a.cs:7:1",
  );
  assert.equal(
    ideUrl("pycharm", "/app", "a.py", 7, 3),
    "pycharm://open?file=%2Fapp%2Fa.py&line=7&column=3",
  );
});
