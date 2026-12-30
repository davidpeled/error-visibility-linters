// The error tree page: draws the tree, links every node to the reader's editor and plays an error's story.
// Inlined after model.js by scripts/build-error-tree.mjs. Text from the graph only ever goes in as textContent.

const graph = JSON.parse(document.getElementById("error-tree-data").textContent);
const words = wordsOf(graph);
const notes = graph.notes || {};
const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const SVG = "http://www.w3.org/2000/svg";

/** Remembers a choice of the reader. File pages may refuse storage; the page works without it. */
const store = {
  get(key) {
    try {
      return localStorage.getItem(`error-tree-${key}`);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`error-tree-${key}`, value);
    } catch {
      return;
    }
  },
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, label, onClick, className = "btn") {
  const node = el("button", className, text);
  node.type = "button";
  node.title = label;
  node.setAttribute("aria-label", label);
  node.addEventListener("click", onClick);
  return node;
}

const state = {
  ide: IDES[store.get("ide")] ? store.get("ide") : graph.ide || "vscode",
  root: store.get(`root:${graph.root}`) || graph.root,
  animation: (store.get("animation") || (graph.animation === false ? "off" : "on")) === "on",
  dark: store.get("theme")
    ? store.get("theme") === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches,
  story: null,
  step: -1,
  playing: false,
  speed: 1,
  timer: 0,
  zoom: 1,
  collapsed: new Set(),
};

/* ── Links ─────────────────────────────────────────────────────── */

const basename = (file) => file.split("/").pop();

/** A link to a place in the code; its address follows the editor and folder chosen in the header. */
function codeLink(file, line, col, text, className) {
  const link = el("a", `code-link ${className || ""}`, text || `${basename(file)}:${line}`);
  link.dataset.file = file;
  link.dataset.line = line;
  link.dataset.col = col || 1;
  link.title = `Open ${file}:${line}`;
  aim(link);
  return link;
}

function aim(link) {
  const { file, line, col } = link.dataset;
  link.href = ideUrl(state.ide, state.root, file, Number(line), Number(col));
}

function copyButton(file, line) {
  return button(
    "⧉",
    `Copy ${file}:${line}`,
    (event) => {
      event.stopPropagation();
      copy(`${file}:${line}`);
    },
    "copy",
  );
}

function copy(text) {
  const done = () => toast(`Copied ${text}`);
  const fallback = () => {
    const area = el("textarea");
    area.value = text;
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    if (copied) done();
    else toast(text);
  };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}

let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text;
  $("toast").dataset.on = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => delete $("toast").dataset.on, 2200);
}

/* ── The stories: one per raise and path ───────────────────────── */

const forest = buildForest(graph);
const OUTCOMES = {
  swallowed: { rank: 0, label: "dropped" },
  uncaught: { rank: 1, label: "uncaught" },
  handled: { rank: 2, label: "handled" },
};
const stories = forest.nodes
  .filter((node) => node.kind === "raise")
  .map((node) => ({ node, ...storyOf(graph, node) }))
  .sort((a, b) => OUTCOMES[a.outcome].rank - OUTCOMES[b.outcome].rank);

/* ── Cards ─────────────────────────────────────────────────────── */

const cards = new Map();
const edges = new Map();
const canvas = $("canvas");
const edgeLayer = document.createElementNS(SVG, "svg");
edgeLayer.setAttribute("class", "edges");
edgeLayer.setAttribute("aria-hidden", "true");
const token = document.createElementNS(SVG, "circle");
token.setAttribute("r", "7");
token.setAttribute("class", "token");
canvas.append(edgeLayer);

function handlerChip(fn, tryIndex, clauseIndex) {
  const clause = fn.tries[tryIndex].catches[clauseIndex];
  const wrap = wrapsOf(fn, tryIndex, clauseIndex)[0];
  const lost = swallows(fn, tryIndex, clauseIndex);
  const fate = wrap
    ? `→ ${wrap.error}`
    : clause.rethrows.length
      ? "↑ rethrows"
      : lost
        ? "✕ drops it"
        : "✓ handles";
  const chip = el("span", `chip ${lost ? "chip-lost" : ""}`);
  chip.append(
    codeLink(fn.file, clause.line, 1, `${words.handler} ${clause.types.join(" | ") || "all"}`),
    el("span", "fate", fate),
  );
  return chip;
}

function buildCard(node) {
  const { fn } = node;
  const card = el("div", `card card-${node.kind}`);
  const head = el("div", "card-head");
  if (node.kind === "raise") {
    const { raise } = node;
    head.append(
      codeLink(fn.file, raise.line, raise.col, `${words.raise} ${raise.error}`, "name"),
      copyButton(fn.file, raise.line),
    );
    card.append(head, codeLink(fn.file, raise.line, raise.col, "", "where"));
    if (raise.in) {
      const from = fn.tries[raise.in[0]].catches[raise.in[1]].types.join(" | ");
      card.append(el("span", "from", `after ${from || "any error"}`));
    }
    card.addEventListener("click", (event) => {
      if (event.target.closest("a, button")) return;
      select(stories.find((story) => story.node === node));
    });
    return card;
  }
  head.append(codeLink(fn.file, fn.line, fn.col, fn.name, "name"), copyButton(fn.file, fn.line));
  card.append(head, codeLink(fn.file, fn.line, fn.col, "", "where"));
  if (node.call) {
    const site = el("span", "called", "called at ");
    site.append(codeLink(node.parent.fn.file, node.call.line, node.call.col));
    if (node.call.why) {
      const added = el("span", "added", "from notes");
      added.title = node.call.why;
      site.append(" ", added);
    }
    card.append(site);
  }
  if (node.recursion) card.append(el("span", "from", "↻ calls itself, shown above"));
  if (!node.recursion) {
    const chips = el("div", "chips");
    fn.tries.forEach((block, t) =>
      block.catches.forEach((_, c) => chips.append(handlerChip(fn, t, c))),
    );
    fn.problems.forEach((problem) => {
      const chip = el("span", "chip chip-problem");
      chip.title = problem.message;
      chip.append(codeLink(fn.file, problem.line, 1, `⚠ ${problem.rule}`));
      chips.append(chip);
    });
    if (chips.children.length) card.append(chips);
  }
  if (node.children.length) {
    const fold = button(
      "▾",
      "Fold or unfold what this function calls",
      () => {
        if (state.collapsed.has(node)) state.collapsed.delete(node);
        else state.collapsed.add(node);
        draw();
      },
      "fold",
    );
    card.append(fold);
  }
  return card;
}

forest.nodes.forEach((node) => {
  const card = buildCard(node);
  cards.set(node, card);
  canvas.append(card);
  if (!node.parent) return;
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("class", node.call && node.call.why ? "edge edge-added" : "edge");
  edgeLayer.append(line);
  edges.set(node, line);
});
edgeLayer.append(token);

/* ── Drawing ───────────────────────────────────────────────────── */

const PAD = 24;

function draw() {
  const keep = state.story ? nodesOfStory(state.story.node, state.story) : null;
  const visible = (node) => !keep || keep.has(node);
  const childrenOf = (node) => (state.collapsed.has(node) ? [] : node.children.filter(visible));
  const roots = forest.roots.filter(visible);
  const sizes = new Map();
  cards.forEach((card, node) => {
    card.hidden = true;
    const line = edges.get(node);
    if (line) line.style.display = "none";
  });
  const reveal = (node) => {
    cards.get(node).hidden = false;
    childrenOf(node).forEach(reveal);
  };
  roots.forEach(reveal);
  const size = (node) => {
    if (!sizes.has(node)) {
      sizes.set(node, { w: cards.get(node).offsetWidth, h: cards.get(node).offsetHeight });
    }
    return sizes.get(node);
  };
  const layout = layoutForest(roots, childrenOf, size, 20, 46);
  layout.spots.forEach((spot, node) => {
    const card = cards.get(node);
    card.style.left = `${PAD + spot.x - size(node).w / 2}px`;
    card.style.top = `${PAD + spot.y}px`;
    card.dataset.folded = String(state.collapsed.has(node));
    if (!node.parent) return;
    const above = layout.spots.get(node.parent);
    const x1 = PAD + above.x;
    const y1 = PAD + above.y + size(node.parent).h;
    const x2 = PAD + spot.x;
    const y2 = PAD + spot.y;
    const middle = (y1 + y2) / 2;
    const line = edges.get(node);
    line.style.display = "";
    line.setAttribute("d", `M${x1} ${y1}C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`);
  });
  state.size = { w: layout.width + PAD * 2, h: layout.height + PAD * 2 };
  canvas.style.width = edgeLayer.style.width = `${state.size.w}px`;
  canvas.style.height = edgeLayer.style.height = `${state.size.h}px`;
  zoomTo(state.zoom);
  paint(false);
}

function zoomTo(zoom) {
  state.zoom = Math.min(Math.max(zoom, 0.3), 1.5);
  canvas.style.transform = `scale(${state.zoom})`;
  const stage = $("stage");
  const width = state.size.w * state.zoom;
  canvas.style.marginLeft = `${Math.max(0, (stage.clientWidth - width) / 2)}px`;
  canvas.style.marginRight = `${width - state.size.w}px`;
  canvas.style.marginBottom = `${state.size.h * (state.zoom - 1)}px`;
}

/** Shows the whole tree, but no smaller than `readable`: what is left can be scrolled to. */
function fit(readable) {
  const stage = $("stage");
  const across = stage.clientWidth / state.size.w;
  const down = parseFloat(getComputedStyle(stage).maxHeight) / state.size.h;
  zoomTo(Math.min(1, Math.max(readable, Math.min(across, down))));
}

/* ── Marks: the same meanings as every visualization on the CS learning site ── */

const UPWARD = new Set(["pass", "wrap", "rethrow", "handled", "swallowed", "uncaught"]);

function paint(animate) {
  const { story, step } = state;
  const marks = new Map();
  const hot = new Map();
  if (story) {
    const shown = step < 0 ? story.steps : story.steps.slice(0, step + 1);
    shown.forEach((entry) => {
      if (entry.type === "call") marks.set(entry.node, "path");
      if (entry.type === "raise") marks.set(entry.node, "change");
    });
    const last = shown[shown.length - 1];
    if (step >= 0 && last.type === "call") marks.set(last.node, "focus");
    if (UPWARD.has(last.type)) {
      marks.set(last.node, last.type === "handled" ? "settled" : "change");
    }
    shown.forEach((entry) => {
      const child = entry.type === "pass" ? entry.from : entry.node;
      if (["call", "raise"].includes(entry.type)) hot.set(child, "focus");
      if (entry.type === "raise" || entry.type === "pass") hot.set(child, "change");
    });
  }
  const ms = animate && !reduceMotion.matches ? Math.min(stepMs() * 0.6, 520) : 0;
  canvas.style.setProperty("--ms", `${ms}ms`);
  cards.forEach((card, node) => {
    card.dataset.mark = marks.get(node) || (story ? "dim" : "");
  });
  edges.forEach((line, node) => {
    line.dataset.mark = hot.get(node) || "";
  });
  token.style.display = "none";
  if (!story || step < 0) return;
  const entry = story.steps[step];
  if (ms) travel(entry, ms);
  reachInto(cards.get(entry.node), animate);
}

/** Slides the token along the edge a step uses: down for a call, up for an error. */
function travel(entry, ms) {
  const up = entry.type === "pass";
  const line = edges.get(up ? entry.from : entry.node);
  if (!line || !["call", "raise", "pass"].includes(entry.type) || line.style.display === "none") {
    return;
  }
  const length = line.getTotalLength();
  const start = performance.now();
  const ticket = (state.ticket = {});
  token.dataset.kind = entry.type === "call" ? "focus" : "change";
  token.style.display = "";
  const frame = (now) => {
    if (state.ticket !== ticket) return;
    const t = Math.min((now - start) / ms, 1);
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    const point = line.getPointAtLength(length * (up ? 1 - eased : eased));
    token.setAttribute("cx", point.x);
    token.setAttribute("cy", point.y);
    if (t < 1) requestAnimationFrame(frame);
    else token.style.display = "none";
  };
  requestAnimationFrame(frame);
}

/** Scrolls the stage, never the page, so the current card stays in view. */
function reachInto(card, animate) {
  const stage = $("stage");
  const box = card.getBoundingClientRect();
  const view = stage.getBoundingClientRect();
  const dx = box.left < view.left ? box.left - view.left : Math.max(0, box.right - view.right);
  const dy = box.top < view.top ? box.top - view.top : Math.max(0, box.bottom - view.bottom);
  if (dx || dy) {
    const smooth = animate && !reduceMotion.matches;
    stage.scrollBy({ left: dx, top: dy, behavior: smooth ? "smooth" : "auto" });
  }
}

/* ── Player ────────────────────────────────────────────────────── */

const stepMs = () => 1300 / state.speed;
const play = button(
  "▶ Play",
  "Play (Space)",
  () => {
    if (state.playing) return setPlaying(false);
    if (state.step >= state.story.steps.length - 1) state.step = -1;
    setPlaying(true);
    go(state.step + 1);
    schedule();
  },
  "btn btn-play",
);
const range = el("input", "range");
range.type = "range";
range.min = "0";
range.setAttribute("aria-label", "Step");
range.addEventListener("input", () => stopAt(Number(range.value) - 1));
const count = el("span", "count");
const speeds = el("span", "seg");
[0.5, 1, 2].forEach((value) => {
  const choice = button(
    `${value}×`,
    `Play at ${value}× speed`,
    () => {
      state.speed = value;
      syncSpeeds();
    },
    "",
  );
  choice.dataset.speed = value;
  speeds.append(choice);
});
function syncSpeeds() {
  [...speeds.children].forEach((choice) =>
    choice.setAttribute("aria-pressed", String(Number(choice.dataset.speed) === state.speed)),
  );
}
const caption = el("p", "caption");
caption.setAttribute("aria-live", "polite");
const controls = el("div", "controls");
controls.append(
  button("⏮", "Back to the whole path", () => stopAt(-1)),
  button("◀", "Previous step (←)", () => stopAt(state.step - 1)),
  play,
  button("▶", "Next step (→)", () => stopAt(state.step + 1)),
  range,
  count,
  speeds,
);
$("player").append(caption, controls);

function setPlaying(playing) {
  state.playing = playing;
  clearTimeout(state.timer);
  play.textContent = playing ? "❚❚ Pause" : "▶ Play";
}

function schedule() {
  state.timer = setTimeout(() => {
    if (state.step >= state.story.steps.length - 1) return setPlaying(false);
    go(state.step + 1);
    schedule();
  }, stepMs());
}

function stopAt(step) {
  setPlaying(false);
  go(step);
}

function go(step) {
  const { story } = state;
  if (!story) return;
  state.step = Math.min(Math.max(step, -1), story.steps.length - 1);
  range.max = String(story.steps.length);
  range.value = String(state.step + 1);
  count.textContent = `${state.step + 1} / ${story.steps.length}`;
  caption.textContent =
    state.step < 0
      ? `The whole path of ${story.node.raise.error}: ${OUTCOMES[story.outcome].label} in ${story.end.fn.name}.`
      : story.steps[state.step].caption;
  paint(true);
  [...$("story").querySelectorAll("li[data-step]")].forEach((item) => {
    item.dataset.on = String(Number(item.dataset.step) === state.step);
  });
}

/* ── Panels ────────────────────────────────────────────────────── */

function select(story) {
  setPlaying(false);
  state.story = story || null;
  state.step = -1;
  state.collapsed.clear();
  [...$("errors").querySelectorAll("button")].forEach((item) =>
    item.setAttribute("aria-pressed", String(item.story === state.story)),
  );
  draw();
  fit(0.6);
  tellStory();
  syncPlayer();
  go(-1);
}

function syncPlayer() {
  $("player").hidden = !state.animation || !state.story;
}

function listErrors() {
  const panel = $("errors");
  const item = (story, title, detail, outcome) => {
    const entry = button("", title, () => select(story), "error-item");
    entry.story = story;
    entry.append(el("span", "error-name", title), el("span", "error-where", detail));
    if (outcome) entry.append(el("span", `badge badge-${outcome}`, OUTCOMES[outcome].label));
    return entry;
  };
  panel.append(el("h2", "", "Errors"));
  panel.append(item(null, "Whole tree", `${stories.length} error paths`));
  const paths = new Map();
  stories.forEach(({ node }) => {
    const key = `${node.fn.id}:${node.raise.line}`;
    paths.set(key, (paths.get(key) || 0) + 1);
  });
  stories.forEach((story) => {
    const { fn, raise } = story.node;
    let entry = story.node;
    while (entry.parent) entry = entry.parent;
    const many = paths.get(`${fn.id}:${raise.line}`) > 1;
    const from = many ? ` via ${story.node.parent.parent?.fn.name || entry.fn.name}` : "";
    panel.append(
      item(story, raise.error, `${basename(fn.file)}:${raise.line}${from}`, story.outcome),
    );
  });

  const lost = swallowingHandlers(graph);
  if (!lost.length) return;
  panel.append(el("h2", "", "Handlers that drop errors"));
  lost.forEach(({ fn, clause }) => {
    const row = el("div", "lost-item");
    row.append(
      codeLink(fn.file, clause.line, 1, `${words.handler} ${clause.types.join(" | ") || "all"}`),
      el("span", "error-where", `${fn.name}, ${basename(fn.file)}:${clause.line}`),
    );
    panel.append(row);
  });
}

function tellStory() {
  const panel = $("story");
  panel.textContent = "";
  const { story } = state;
  if (!story) {
    panel.append(
      el("h2", "", "What happens to an error"),
      el("p", "muted", "Pick an error on the left, or click a red card, to see its way up."),
    );
    return;
  }
  panel.append(el("h2", "", `What happens to ${story.node.raise.error}`));
  if (story.node.raise.text) panel.append(el("pre", "source", story.node.raise.text));
  story.errors.forEach((error) => {
    const note = (notes.errors || {})[error];
    if (note) panel.append(el("p", "note", story.errors.length > 1 ? `${error}: ${note}` : note));
  });
  const steps = el("ol", "steps");
  story.steps.forEach((entry, index) => {
    const row = el("li");
    row.dataset.step = index;
    row.dataset.type = entry.type;
    const file = entry.type === "call" && entry.from ? entry.from.fn.file : entry.node.fn.file;
    const text = el("span", "step-text", entry.caption);
    if (entry.note) text.append(el("span", "step-note", entry.note));
    row.append(text, codeLink(file, entry.line), copyButton(file, entry.line));
    row.addEventListener("click", (event) => {
      if (!event.target.closest("a, button") && state.animation) stopAt(index);
    });
    steps.append(row);
  });
  panel.append(steps);
}

/** What the tree leaves out, so a reader can judge it: calls the parser lost, and calls the notes removed. */
function listOpenCalls() {
  const section = (title, detail, calls, describe) => {
    if (!calls.length) return;
    const details = el("details");
    const items = el("ul", "open-list");
    calls.forEach((call) => {
      const row = el("li");
      row.append(codeLink(call.from.split("#")[0], call.line), ...describe(call));
      items.append(row);
    });
    details.append(el("summary", "", title), el("p", "muted", detail), items);
    $("open-calls").hidden = false;
    $("open-calls").append(details);
  };
  const plural = (n) => `${n} call${n === 1 ? "" : "s"}`;
  const nameOf = (id) => id.split("#")[1];
  section(
    `${plural(graph.unresolved.length)} the parser could not follow`,
    "These may lead to functions in this project. The tree leaves them out until the notes link them.",
    graph.unresolved,
    (call) => {
      const maybe = call.candidates.map(nameOf).join(", ");
      return [el("code", "", call.text), el("span", "muted", maybe && `maybe ${maybe}`)];
    },
  );
  const cuts = notes.cuts || [];
  section(
    `${plural(cuts.length)} removed by the notes`,
    "The parser saw these calls, but the notes say that errors do not travel back through them.",
    cuts,
    (cut) => [el("code", "", nameOf(cut.to)), el("span", "muted", cut.why)],
  );
}

/* ── Start ─────────────────────────────────────────────────────── */

function setTheme(dark) {
  state.dark = dark;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function start() {
  setTheme(state.dark);
  $("theme").addEventListener("click", () => {
    setTheme(!state.dark);
    store.set("theme", state.dark ? "dark" : "light");
  });
  const title = notes.title || `How errors travel in ${graph.name}`;
  $("title").textContent = title;
  document.title = title;
  $("summary").textContent =
    notes.summary ||
    "Every call that can end in an error, from the entry points down. Click a name to open it in your editor.";
  $("meta").textContent =
    `${graph.functions.length} functions, ${stories.length} error paths` +
    (forest.truncated ? `. The tree stops at ${MAX_NODES} nodes: narrow it with --error.` : "");

  Object.entries(IDES).forEach(([value, { label }]) => {
    const option = el("option", "", label);
    option.value = value;
    $("ide").append(option);
  });
  const aimAll = () => document.querySelectorAll("a.code-link").forEach(aim);
  $("ide").value = state.ide;
  $("ide").addEventListener("change", () => {
    state.ide = $("ide").value;
    store.set("ide", state.ide);
    aimAll();
  });
  $("root").value = state.root;
  $("root").addEventListener("input", () => {
    state.root = $("root").value.trim() || graph.root;
    store.set(`root:${graph.root}`, state.root);
    aimAll();
  });
  $("animate").checked = state.animation;
  $("animate").addEventListener("change", () => {
    state.animation = $("animate").checked;
    store.set("animation", state.animation ? "on" : "off");
    syncPlayer();
    stopAt(-1);
  });

  [
    ["focus", "Call"],
    ["change", "Error on its way"],
    ["settled", "Handled"],
  ].forEach(([mark, text]) => {
    const item = el("li", "", text);
    const swatch = el("i");
    swatch.style.background = `var(--color-viz-${mark})`;
    item.prepend(swatch);
    $("legend").append(item);
  });
  $("zoom").append(
    button("−", "Zoom out", () => zoomTo(state.zoom / 1.2)),
    button("Fit", "Fit the tree to the screen", () => fit(0.2)),
    button("+", "Zoom in", () => zoomTo(state.zoom * 1.2)),
  );

  document.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || $("player").hidden) return;
    // Fields use the arrows themselves, and Space presses whatever has the focus.
    if (event.target.closest("input:not([type=checkbox]), select")) return;
    if (event.key === " " && event.target.closest("input, button, a, summary")) return;
    if (event.key === " ") play.click();
    else if (event.key === "ArrowRight") stopAt(state.step + 1);
    else if (event.key === "ArrowLeft") stopAt(state.step - 1);
    else return;
    event.preventDefault();
  });
  window.addEventListener("resize", () => zoomTo(state.zoom));

  syncSpeeds();
  listErrors();
  listOpenCalls();
  const focus = graph.focus && stories.find((s) => s.node.raise.error === graph.focus);
  select(focus || stories[0]);
}

start();
