// The error tree model: turns the graph a language's `erv-tree` writes (format: README.md) into the tree the page
// draws and the story each error tells. Pure functions, no DOM: `node --test` imports this file, and
// scripts/build-error-tree.mjs strips the `export` keywords and inlines it into the page.

/** Types that catch everything, as `except BaseException` or a `catch` without a type does. */
const CATCH_ALL = new Set(["Exception", "BaseException", "Throwable", "Error"]);

/** A tree larger than this stops growing: a function called from many places repeats under each caller. */
export const MAX_NODES = 600;

const WORDS = {
  python: { raise: "raise", raises: "raises", handler: "except" },
  typescript: { raise: "throw", raises: "throws", handler: "catch" },
  csharp: { raise: "throw", raises: "throws", handler: "catch" },
};

export function wordsOf(graph) {
  return WORDS[graph.language] || WORDS.typescript;
}

/** Whether `error` is `type` or one of its subclasses, as far as the project's own classes tell. */
export function isA(graph, error, type) {
  const seen = new Set();
  const queue = [error];
  while (queue.length) {
    const name = queue.pop();
    if (name === type) return true;
    if (seen.has(name)) continue;
    seen.add(name);
    const known = graph.errors[name];
    if (known) queue.push(...known.bases);
  }
  return false;
}

export function catches(graph, clause, error) {
  if (clause.types.length === 0) return true;
  return clause.types.some((type) => CATCH_ALL.has(type) || isA(graph, error, type));
}

/** A handler that neither raises nor uses the error: the failure ends there and nobody hears of it. */
export function swallows(fn, tryIndex, clauseIndex) {
  const clause = fn.tries[tryIndex].catches[clauseIndex];
  return (
    !clause.uses && clause.rethrows.length === 0 && wrapsOf(fn, tryIndex, clauseIndex).length === 0
  );
}

/** The new errors a handler raises in place of the one it caught. */
export function wrapsOf(fn, tryIndex, clauseIndex) {
  return fn.raises.filter(
    (raise) => raise.in && raise.in[0] === tryIndex && raise.in[1] === clauseIndex,
  );
}

/**
 * The whole forest: `{ nodes, roots, truncated }`. A `fn` node is one call of a function (or an entry point), a
 * `raise` node is one place that raises. Functions that lead to no raise and no handler are left out.
 */
export function buildForest(graph) {
  const byId = new Map(graph.functions.map((fn) => [fn.id, fn]));
  const callers = new Map();
  for (const fn of graph.functions) {
    for (const call of fn.calls) {
      for (const to of call.to) {
        if (!callers.has(to)) callers.set(to, new Set());
        if (to !== fn.id) callers.get(to).add(fn.id);
      }
    }
  }

  const relevant = new Set();
  const queue = graph.functions
    .filter((fn) => fn.raises.length || fn.tries.length)
    .map((f) => f.id);
  while (queue.length) {
    const id = queue.pop();
    if (relevant.has(id)) continue;
    relevant.add(id);
    queue.push(...(callers.get(id) || []));
  }

  const nodes = [];
  let truncated = false;
  const reached = new Set();
  const add = (node) => {
    node.key = nodes.length;
    node.children = [];
    node.depth = node.parent ? node.parent.depth + 1 : 0;
    nodes.push(node);
    if (node.parent) node.parent.children.push(node);
    return node;
  };

  const grow = (fn, call, parent) => {
    if (nodes.length >= MAX_NODES) {
      truncated = true;
      return null;
    }
    const node = add({ kind: "fn", fn, call, parent, recursion: false });
    reached.add(fn.id);
    for (let up = parent; up; up = up.parent) {
      if (up.fn === fn) {
        node.recursion = true;
        return node;
      }
    }
    const parts = [
      ...fn.raises.map((raise) => ({ line: raise.line, raise })),
      ...fn.calls.flatMap((c) =>
        c.to.filter((id) => relevant.has(id)).map((id) => ({ line: c.line, call: c, to: id })),
      ),
    ].sort((a, b) => a.line - b.line);
    for (const part of parts) {
      if (part.raise) add({ kind: "raise", fn, raise: part.raise, parent: node });
      else grow(byId.get(part.to), part.call, node);
    }
    return node;
  };

  const roots = [];
  const plant = (fn) => {
    const root = grow(fn, null, null);
    if (root) roots.push(root);
  };
  for (const fn of graph.functions) {
    if (relevant.has(fn.id) && !(callers.get(fn.id) || new Set()).size) plant(fn);
  }
  // Functions that only call each other have no entry point of their own: start from the first one.
  for (const fn of graph.functions) if (relevant.has(fn.id) && !reached.has(fn.id)) plant(fn);
  return { nodes, roots, truncated };
}

const list = (names) => names.join(", ");

/**
 * What happens to the error raised at `raiseNode` on its way up: `{ steps, outcome, end, errors }`.
 * The steps are the animation: down the calls to the raise, then up through the handlers. `outcome` is
 * `handled`, `swallowed` or `uncaught`.
 */
export function storyOf(graph, raiseNode) {
  const words = wordsOf(graph);
  const notes = (graph.notes && graph.notes.functions) || {};
  const steps = [];
  const step = (type, node, line, caption, extra) =>
    steps.push({ type, node, line, caption, note: "", ...extra });

  const path = [];
  for (let node = raiseNode.parent; node; node = node.parent) path.unshift(node);
  path.forEach((node, index) => {
    const caller = path[index - 1];
    step(
      "call",
      node,
      caller ? node.call.line : node.fn.line,
      caller ? `${caller.fn.name} calls ${node.fn.name}.` : `The call starts in ${node.fn.name}.`,
      { from: caller || null, note: notes[node.fn.id] || "" },
    );
  });

  let error = raiseNode.raise.error;
  const errors = [error];
  const inside = raiseNode.raise.in;
  const cause = inside ? raiseNode.fn.tries[inside[0]].catches[inside[1]] : null;
  step(
    "raise",
    raiseNode,
    raiseNode.raise.line,
    `${raiseNode.fn.name} ${words.raises} ${error}` +
      (cause ? ` after catching ${cause.types.length ? list(cause.types) : "an error"}.` : "."),
    { from: raiseNode.parent },
  );

  let node = raiseNode.parent;
  let guards = raiseNode.raise.guards;
  let from = raiseNode;
  while (node) {
    const { fn } = node;
    for (let i = 0; i < guards.length; i++) {
      const block = fn.tries[guards[i]];
      const index = block.catches.findIndex((clause) => catches(graph, clause, error));
      if (index < 0) continue;
      const clause = block.catches[index];
      const named = clause.types.length ? `${words.handler} ${list(clause.types)}` : words.handler;
      const logs = clause.logs.length ? ` It can log the error (line ${clause.logs[0]}).` : "";
      const filter = clause.filter ? " when its filter matches" : "";
      const wrap = wrapsOf(fn, guards[i], index)[0];
      if (wrap) {
        step(
          "wrap",
          node,
          wrap.line,
          `${fn.name} catches it (${named})${filter} and ${words.raises} ${wrap.error} instead.${logs}`,
          { from },
        );
        error = wrap.error;
        errors.push(error);
        // The new error leaves from inside the handler: only the blocks around that `try` can catch it.
        guards = wrap.guards;
        i = -1;
      } else if (clause.rethrows.length) {
        step(
          "rethrow",
          node,
          clause.rethrows[0],
          `${fn.name} catches it (${named})${filter} and lets it continue.${logs}`,
          { from },
        );
      } else {
        const lost = swallows(fn, guards[i], index);
        step(
          lost ? "swallowed" : "handled",
          node,
          clause.line,
          lost
            ? `${fn.name} catches it (${named})${filter} and drops it: the error itself is not logged, used or rethrown.`
            : `${fn.name} handles it (${named})${filter}. The error stops here.${logs}`,
          { from },
        );
        return { steps, outcome: lost ? "swallowed" : "handled", end: node, errors };
      }
      from = node;
    }
    if (!node.parent) break;
    step(
      "pass",
      node.parent,
      node.call.line,
      `Nothing in ${fn.name} stops it: the error goes up to ${node.parent.fn.name}, line ${node.call.line}.`,
      { from: node },
    );
    from = node;
    guards = node.call.guards;
    node = node.parent;
  }
  step(
    "uncaught",
    node,
    node.fn.line,
    `${node.fn.name} is the last function in this code: the error leaves it uncaught.`,
    { from },
  );
  return { steps, outcome: "uncaught", end: node, errors };
}

/** The nodes to draw for one story: its path, and the handler raises the error turns into. */
export function nodesOfStory(raiseNode, story) {
  const keep = new Set([raiseNode]);
  for (let node = raiseNode.parent; node; node = node.parent) keep.add(node);
  for (const step of story.steps) {
    if (step.type !== "wrap") continue;
    for (const child of step.node.children) {
      if (child.kind === "raise" && child.raise.line === step.line) keep.add(child);
    }
  }
  return keep;
}

/** Handlers that drop what they catch, one entry per handler: `{ fn, clause }`. */
export function swallowingHandlers(graph) {
  return graph.functions.flatMap((fn) =>
    fn.tries.flatMap((block, t) =>
      block.catches.filter((_, c) => swallows(fn, t, c)).map((clause) => ({ fn, clause })),
    ),
  );
}

/**
 * Top-down tidy layout. `size(node)` gives `{ w, h }`; returns node centers (x) and tops (y) in pixels and the
 * size of the drawing. Every level is as tall as its tallest card, and a parent sits over the middle of its
 * children.
 */
export function layoutForest(roots, childrenOf, size, gapX, gapY) {
  const spots = new Map();
  const levels = [];
  const measure = (node, depth) => {
    levels[depth] = Math.max(levels[depth] || 0, size(node).h);
    childrenOf(node).forEach((child) => measure(child, depth + 1));
  };
  roots.forEach((root) => measure(root, 0));
  const tops = [];
  levels.reduce((top, height, depth) => {
    tops[depth] = top;
    return top + height + gapY;
  }, 0);

  const shift = (node, dx) => {
    spots.get(node).x += dx;
    childrenOf(node).forEach((child) => shift(child, dx));
  };
  // Places a subtree with its left edge at `left`; returns its right edge.
  const place = (node, depth, left) => {
    const { w } = size(node);
    const kids = childrenOf(node);
    let right = left;
    kids.forEach((child, index) => {
      right = place(child, depth + 1, index ? right + gapX : right);
    });
    const own = kids.length
      ? (spots.get(kids[0]).x + spots.get(kids[kids.length - 1]).x) / 2
      : left + w / 2;
    spots.set(node, { x: own, y: tops[depth] });
    const overhang = left - (own - w / 2);
    if (overhang > 0) {
      shift(node, overhang);
      right += overhang;
    }
    return Math.max(right, spots.get(node).x + w / 2);
  };
  let right = 0;
  roots.forEach((root, index) => {
    right = place(root, 0, index ? right + gapX * 2 : 0);
  });
  const last = levels.length - 1;
  return { spots, width: right, height: last < 0 ? 0 : tops[last] + levels[last] };
}

const encodePath = (path) =>
  path.split("/").map(encodeURIComponent).join("/").replace(/%3A/g, ":").replace(/%40/g, "@");
const vscodeLike = (scheme) => (path, line, col) =>
  `${scheme}://file/${encodePath(path.replace(/^\//, ""))}:${line}:${col}`;
const jetbrains = (scheme) => (path, line, col) =>
  `${scheme}://open?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;

/** The editors a node can open in, by the name `--ide` takes. */
export const IDES = {
  vscode: { label: "VS Code", url: vscodeLike("vscode") },
  "vscode-insiders": { label: "VS Code Insiders", url: vscodeLike("vscode-insiders") },
  cursor: { label: "Cursor", url: vscodeLike("cursor") },
  windsurf: { label: "Windsurf", url: vscodeLike("windsurf") },
  zed: { label: "Zed", url: vscodeLike("zed") },
  idea: { label: "IntelliJ IDEA", url: jetbrains("idea") },
  webstorm: { label: "WebStorm", url: jetbrains("webstorm") },
  pycharm: { label: "PyCharm", url: jetbrains("pycharm") },
  rider: { label: "Rider", url: jetbrains("rider") },
};

/** The link that opens `file` (relative to the project) at a line, in the reader's editor. */
export function ideUrl(ide, root, file, line, col) {
  const path = `${root.replace(/\\/g, "/").replace(/\/+$/, "")}/${file}`;
  return (IDES[ide] || IDES.vscode).url(path, line, col || 1);
}
