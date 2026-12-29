#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import plugin from "../index.js";
import { buildGraph, readProject } from "./extract.js";
import { applyNotes, loadNotes, NotesError, type Notes } from "./notes.js";

const IDES = [
  "vscode",
  "vscode-insiders",
  "cursor",
  "windsurf",
  "zed",
  "idea",
  "webstorm",
  "pycharm",
  "rider",
];
const MARKER = "/*TREE_DATA*/";
const HELP = `Usage: erv-tree [options] [paths...]

Draw how errors travel through a project: a call tree on one HTML page, where every node opens the file,
function or line in your editor.

  --error NAME      only the calls that can end in this error
  --notes FILE      JSON with texts and links
  --json            print the graph instead of the page
  --out FILE        the page to write (default: error-tree.html)
  --ide NAME        editor the links open: ${IDES.join(", ")}
  --root DIR        project folder; file names are relative to it (default: .)
  --link-root DIR   project folder on the reader's machine, if different
  --no-animation    start with the animation switched off
  --version, --help
`;

function render(graph: object): string {
  const template = readFileSync(new URL("../../assets/error-tree.html", import.meta.url), "utf8");
  // `<` never appears raw, so no text in the graph can close the script element.
  const data = JSON.stringify(graph).replaceAll("<", "\\u003c");
  return template.replace(MARKER, () => data);
}

function fail(message: string): number {
  console.error(`erv-tree: ${message}`);
  return 2;
}

/** Runs the command and returns its exit code. */
export async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        error: { type: "string" },
        notes: { type: "string" },
        json: { type: "boolean" },
        out: { type: "string", default: "error-tree.html" },
        ide: { type: "string", default: "vscode" },
        root: { type: "string", default: "." },
        "link-root": { type: "string" },
        "no-animation": { type: "boolean" },
        version: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    return fail(`${(error as Error).message}\n\n${HELP}`);
  }
  const { values } = parsed;
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.version) {
    console.log(`erv-tree ${plugin.meta.version}`);
    return 0;
  }
  if (!IDES.includes(values.ide)) return fail(`--ide must be one of ${IDES.join(", ")}`);
  const paths = parsed.positionals.length > 0 ? parsed.positionals : ["."];
  const missing = paths.filter((item) => !existsSync(item));
  if (missing.length > 0) return fail(`no such file or folder: ${missing.join(", ")}`);

  const root = path.resolve(values.root);
  const { project, facts } = await readProject(paths, root);
  const { error } = values;
  if (error && !facts.some((item) => item.raises.some((raise) => raise.error === error))) {
    return fail(`nothing throws ${error}`);
  }
  let notes: Notes = {};
  if (values.notes) {
    try {
      notes = applyNotes(loadNotes(values.notes), facts);
    } catch (problem) {
      if (!(problem instanceof NotesError)) throw problem;
      return fail(`${values.notes} does not fit the code:\n${problem.message}`);
    }
  }

  const graph = buildGraph(project, facts, path.basename(root), error);
  if (values.json) {
    console.log(JSON.stringify(graph, null, 1));
    return 0;
  }
  const page = {
    ...graph,
    root: values["link-root"] ?? root.split(path.sep).join("/"),
    ide: values.ide,
    animation: !values["no-animation"],
    focus: error ?? null,
    notes,
  };
  mkdirSync(path.dirname(path.resolve(values.out)), { recursive: true });
  writeFileSync(values.out, render(page));
  const throws = graph.functions.reduce((sum, item) => sum + item.raises.length, 0);
  console.log(
    `${values.out}: ${graph.functions.length} functions, ${throws} throws, ` +
      `${graph.unresolved.length} calls the parser could not follow`,
  );
  return 0;
}

// npm runs a bin through a link, so compare real paths.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
