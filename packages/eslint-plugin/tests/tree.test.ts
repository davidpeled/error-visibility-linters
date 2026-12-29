import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/tree/cli.js";
import type { buildGraph } from "../src/tree/extract.js";

type Graph = ReturnType<typeof buildGraph>;
const examples = fileURLToPath(new URL("../../../examples/typescript/", import.meta.url));

let out: string[];
let err: string[];
let root: string;

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, "log").mockImplementation((text: string) => void out.push(text));
  vi.spyOn(console, "error").mockImplementation((text: string) => void err.push(text));
  root = mkdtempSync(path.join(tmpdir(), "erv-tree-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function write(files: Record<string, string>): void {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
}

async function graph(folder = root, ...args: string[]): Promise<Graph> {
  out = [];
  expect(await main([folder, "--root", folder, "--json", ...args]), err.join("\n")).toBe(0);
  return JSON.parse(out.join("\n")) as Graph;
}

function find(found: Graph, name: string): Graph["functions"][number] {
  const matches = found.functions.filter((item) => item.name === name);
  expect(matches, `${name} in ${found.functions.map((item) => item.name).join()}`).toHaveLength(1);
  return matches[0]!;
}

const callees = (found: Graph, name: string): string[] =>
  find(found, name).calls.flatMap((call) => call.to.map((id) => id.split("#")[1]!));

describe("examples", () => {
  it("follows the ordering service from main to the payment client", async () => {
    const found = await graph(path.join(examples, "ordering-service"));
    expect(callees(found, "OrderService.pay")).toEqual([
      "OrderRepository.get",
      "createLogger.warn",
      "createPaymentClient.charge",
    ]);
    expect(find(found, "OrderService.pay").tries).toEqual([
      {
        line: 29,
        catches: [{ line: 33, types: [], logs: [35], rethrows: [37], uses: true, filter: false }],
      },
    ]);
    // `if (error instanceof AppError) { ...; return; }` is a handler of its own.
    const [split] = find(found, "createOrderServer").tries;
    expect(split!.catches.map((clause) => clause.types)).toEqual([["AppError"], []]);
    expect(find(found, "createPaymentClient.charge").raises[0]).toEqual({
      line: 15,
      col: 9,
      error: "PaymentFailedError",
      text: "throw new PaymentFailedError(orderId, { cause: error });",
      guards: [],
      in: [0, 0],
    });
    expect(found.errors["PaymentFailedError"]).toEqual({ bases: ["AppError"] });
  });

  it("shows every rule's problem on its function", async () => {
    const found = await graph(path.join(examples, "ordering-service-violations"));
    const rules = found.functions.flatMap((item) => item.problems.map((problem) => problem.rule));
    expect(new Set(rules).size).toBe(7);
  });

  it("has notes that fit the code", async () => {
    const folder = path.join(examples, "ordering-service");
    await graph(folder, "--notes", path.join(folder, "error-tree.notes.json"));
  });
});

describe("calls", () => {
  it("resolves methods by annotations, constructors and return types", async () => {
    write({
      "src/store.ts": `
        export abstract class Base { load(): void { throw new TypeError("x"); } }
        export class Store extends Base {
          constructor() { super(); }
          override load(): void { super.load(); }
          static make(): Store { return new Store(); }
        }
        export class Cached extends Store { override load(): void {} }
        export function make() { return new Store(); }
        export const arrow = () => new Store();
        export const shared = new Store();
        export async function fetchStore(): Promise<Store | null> { return null; }
        export default Store;
      `,
      "src/index.ts": `
        export * from "./store.js";
        export { make as build } from "./store.js";
        export * as all from "./missing.js";
      `,
      "src/use.ts": `
        import Default, { Store, build, shared, fetchStore, arrow } from "@/index.js";
        import * as store from "./store";
        import external from "external";
        interface Deps { store: Store }
        type More = { deps: Deps };
        class Service {
          #hidden: Store;
          typed!: Store;
          value = new Store();
          handler = () => { this.typed.load(); };
          static { shared.load(); }
          constructor(private readonly given: Store, other: Store) { this.#hidden = other; }
          byField() { this.typed.load(); }
          byHidden() { this.#hidden.load(); }
          byValue() { this.value.load(); }
          byParameterProperty() { this.given!.load(); }
          byThis() { this.byField(); }
        }
        class Child extends Service { byInherited() { this.typed?.load(); } }
        function byInterface(more: More) { more.deps.store.load(); }
        function byReturn() { build().load(); }
        function byArrow() { arrow().load(); }
        function byImportedValue() { shared.load(); }
        async function byAwait() { (await fetchStore())!.load(); }
        function byCast(value: unknown) { (value as Store).load(); }
        function byNamespace() { store.make(); store.Store.make(); }
        function byClosure(outer: Store) { [1].forEach(() => outer.load()); }
        function byExternal(text: string, thing: external.Thing) {
          JSON.parse(text).load(); external.load(); thing.load(); external(); text.load();
        }
        function byUnknown({ a }: any, [b]: any, c = 1, ...d) {
          a.load(); a(); b.nothing(); d[0].load(); c.x["load"]();
        }
      `,
    });
    const found = await graph();
    const both = ["Store.load", "Cached.load"];
    for (const name of [
      "Service.byField",
      "Service.byHidden",
      "Service.byParameterProperty",
      "Service.handler",
      "Child.byInherited",
      "byInterface",
      "byImportedValue",
      "byCast",
      "byClosure",
    ]) {
      expect(callees(found, name), name).toEqual(both);
    }
    expect(callees(found, "Service.byValue")).toEqual(both);
    expect(callees(found, "byReturn")).toEqual([...both, "make"]);
    expect(callees(found, "byArrow")).toEqual([...both, "arrow"]);
    expect(callees(found, "byAwait")).toEqual([...both, "fetchStore"]);
    expect(callees(found, "byNamespace")).toEqual(["make", "Store.make"]);
    expect(callees(found, "Store.load")).toEqual(["Base.load"]);
    expect(callees(found, "Service.byThis")).toEqual(["Service.byField"]);
    expect(callees(found, "byExternal")).toEqual([]);
    const lost = found.unresolved.map((item) => [item.from.split("#")[1], item.text]);
    expect(lost).toEqual([
      ["byUnknown", "a.load"],
      ["byUnknown", "a"],
      ["byUnknown", "d[0].load"],
      ["byUnknown", 'c.x["load"]'],
    ]);
    expect(found.errors["TypeError"]).toEqual({ bases: ["Error"] });
  });

  it("finds the methods of object literals written for an interface", async () => {
    write({
      "a.ts": `
        interface Client { send(): void }
        const real: Client = { send() { throw new RangeError(); }, nested: { deep: () => {} }, ...x };
        const fake = { send: () => {} } satisfies Client;
        function use(client: Client) { client.send(); fake.send(); }
        exports.named = function () { use(real); };
      `,
    });
    const found = await graph();
    expect(callees(found, "use")).toEqual(["real.send", "fake.send", "fake.send"]);
    expect(callees(found, "named")).toEqual(["use"]);
    expect(find(found, "real.nested.deep").line).toBe(3);
  });
});

describe("handlers", () => {
  it("knows which handler sees an async failure", async () => {
    write({
      "a.ts": `
        async function work() { throw new Error("x"); }
        async function run(report) {
          try {
            work();
            await work();
            await Promise.all([work(), 1]);
            await work().finally(() => {});
          } catch {}
          work().catch(report);
          work().catch(log);
          await Promise.reject(new SyntaxError("y"));
        }
        function log(error) {}
      `,
    });
    const run = find(await graph(), "run");
    const guards = run.calls
      .filter((call) => call.to[0]!.endsWith("#work"))
      .map((call) => [call.line, call.guards]);
    expect(guards).toEqual([
      [5, []],
      [6, [0]],
      [7, [0]],
      [8, [0]],
      [10, [1]],
      [11, [2]],
    ]);
    expect(run.calls.some((call) => call.to[0]!.endsWith("#log"))).toBe(true);
    expect(run.raises.map((raise) => raise.error)).toEqual(["SyntaxError"]);
    expect(run.tries[0]!.catches[0]!.uses).toBe(false);
  });

  it("reads instanceof checks as handlers of their own", async () => {
    write({
      "a.ts": `
        function a() {
          try { x(); } catch (error) {
            if (error instanceof A || error instanceof ns.B) return 1;
            if (!(error instanceof C)) throw error;
            logger.warn("c", error);
          }
        }
        function b() {
          try { x(); } catch (error) {
            if (error instanceof A) { note(); } else { throw new D(error); }
          } finally { done(); }
        }
        function c() {
          try { x(); } catch (error) {
            if (other) return;
            if (error instanceof A) note();
            throw make().problem;
          }
          try { x(); } finally { throw "text"; }
        }
        function d() {
          try { x(); } catch (error) { return { error: 1, x: y.error }; }
        }
      `,
    });
    const found = await graph();
    const brief = (name: string) =>
      find(found, name).tries[0]!.catches.map((c) => [c.types, c.logs, c.rethrows, c.uses]);
    expect(brief("a")).toEqual([
      [["A", "B"], [], [], true],
      [["C"], [6], [], true],
      [[], [], [5], true],
    ]);
    expect(brief("b")).toEqual([
      [["A"], [], [], true],
      [[], [], [], true],
    ]);
    expect(find(found, "b").raises[0]).toMatchObject({ error: "D", in: [0, 1] });
    expect(brief("c")).toHaveLength(1);
    expect(find(found, "c").raises.map((raise) => raise.error)).toEqual([
      "problem",
      "unknown error",
    ]);
    expect(brief("d")).toEqual([[[], [], [], false]]);
  });

  it("uses the logger names and disable comments of the project", async () => {
    write({
      "eslint.config.js": `export default [{ settings: { errorVisibility: { loggers: ["audit"] } } }];`,
      "package.json": `{ "type": "module" }`,
      "a.js": `
        try { x(); } catch (error) { audit.error("x", error); }
        // eslint-disable-next-line error-visibility/no-empty-catch
        try { x(); } catch {}
      `,
    });
    const top = find(await graph(), "a.js");
    expect(top.tries[0]!.catches[0]!.logs).toEqual([2]);
    expect(top.problems.map((problem) => problem.rule)).not.toContain("no-empty-catch");
  });
});

describe("command", () => {
  const dataOf = (file: string): Record<string, unknown> => {
    const html = readFileSync(file, "utf8");
    const match = /id="error-tree-data">([\s\S]*?)<\/script>/.exec(html);
    return JSON.parse(match![1]!) as Record<string, unknown>;
  };

  it("skips tests, declarations, tools' folders and files that do not parse", async () => {
    write({
      "a.ts": "",
      "a.test.ts": "",
      "a.d.ts": "",
      "node_modules/x/index.js": "",
      "__tests__/b.ts": "",
      "broken.ts": "function (",
      "notes.txt": "",
    });
    expect((await graph()).functions.map((item) => item.file)).toEqual(["a.ts"]);
    expect(err.join("\n")).toContain("skipped broken.ts:1:");
    out = [];
    await main([path.join(root, "a.test.ts"), "--root", root, "--json"]);
    expect(out.join("\n")).toContain("a.test.ts");
  });

  it("writes a page with the notes and only one error's functions", async () => {
    write({
      "a.ts": `function run(step) { step(); }
function step() { throw new RangeError("</script>$&"); }
function other() { throw new TypeError(); }
run(step);`,
      "notes.json": JSON.stringify({
        title: "T",
        summary: "S",
        functions: { "a.ts#run": "runs" },
        errors: { RangeError: "bad" },
        links: [{ from: "a.ts#run", line: 1, to: "a.ts#step", why: "the caller passes step" }],
        cuts: [{ from: "a.ts#<module>", line: 4, to: "a.ts#run", why: "never" }],
      }),
    });
    const page = path.join(root, "docs/tree.html");
    const args = [root, "--root", root, "--notes", path.join(root, "notes.json"), "--out", page];
    expect(await main([...args, "--error", "RangeError", "--ide", "zed"]), err.join()).toBe(0);
    expect(out[0]).toContain("2 functions, 1 throws, 0 calls");
    const data = dataOf(page);
    expect(data).toMatchObject({ ide: "zed", animation: true, focus: "RangeError", root });
    expect(data["notes"]).toMatchObject({ title: "T", summary: "S" });
    expect(JSON.stringify(data["functions"])).toContain("</script>$&");
    expect(JSON.stringify(data["functions"])).toContain("the caller passes step");
  });

  it("explains bad arguments", async () => {
    write({ "a.ts": "" });
    expect(await main(["--nope"])).toBe(2);
    expect(await main(["--ide", "notepad"])).toBe(2);
    expect(await main([path.join(root, "missing")])).toBe(2);
    expect(await main([root, "--error", "NopeError"])).toBe(2);
    expect(err.at(-1)).toContain("nothing throws NopeError");
    expect(await main(["--help"])).toBe(0);
    expect(await main(["--version"])).toBe(0);
    expect(out.at(-1)).toMatch(/^erv-tree \d/);
  });

  const missing = { from: "a.ts#run", line: 9, to: "a.ts#run", why: "" };
  it.each([
    ["{", "cannot read"],
    ["[]", "must hold a JSON object"],
    ['{"bogus":1}', 'unknown key "bogus"'],
    ['{"title":1}', "title must be text"],
    ['{"functions":[]}', "functions must map names to text"],
    ['{"functions":{"x":"y"}}', "no function x"],
    ['{"errors":{"X":"y"}}', "nothing throws X"],
    ['{"links":1}', "links must be a list"],
    ['{"links":[1]}', "needs exactly from, line, to and why"],
    [JSON.stringify({ links: [{ ...missing, to: "b" }] }), "no function b"],
    [JSON.stringify({ links: [missing] }), "a.ts#run has no such call on line 9"],
    [JSON.stringify({ cuts: [missing] }), "a.ts#run has no such call on line 9"],
  ])("rejects notes that do not fit: %s", async (notes, message) => {
    write({ "a.ts": "function run() {}", "notes.json": notes });
    expect(await main([root, "--root", root, "--notes", path.join(root, "notes.json")])).toBe(2);
    expect(err.at(-1)).toContain(message);
  });
});
