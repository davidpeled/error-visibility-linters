import { readFileSync } from "node:fs";
import type { Facts, Site } from "./extract.js";

/*
 * The notes file: what an assistant (or a person) adds to the graph the parser read. `links` connect calls the
 * parser could not follow, and `cuts` remove calls it followed although no error travels back through them.
 * Everything else is text for the page. A note that names a function or a line that does not exist is an error, so
 * a page never shows a made-up place.
 */

export interface Notes {
  title?: string;
  summary?: string;
  functions?: Record<string, string>;
  errors?: Record<string, string>;
  links?: unknown[];
  cuts?: unknown[];
}

/** The notes file cannot be used. The message lists every problem in it. */
export class NotesError extends Error {
  override name = "NotesError";
}

const KEYS = ["cuts", "errors", "functions", "links", "summary", "title"];
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function loadNotes(file: string): Record<string, unknown> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new NotesError(`cannot read ${file}: ${(error as Error).message}`, { cause: error });
  }
  if (!isObject(raw)) throw new NotesError(`${file} must hold a JSON object`);
  return raw;
}

/** Adds the links to the call sites and returns the texts for the page. */
export function applyNotes(raw: Record<string, unknown>, facts: Facts[]): Notes {
  const byId = new Map(facts.map((item) => [item.func.id, item]));
  const problems = Object.keys(raw)
    .filter((key) => !KEYS.includes(key))
    .map((key) => `unknown key "${key}", allowed: ${KEYS.join(", ")}`);
  const notes: Notes = {};
  for (const key of ["title", "summary"] as const) {
    const value = raw[key];
    if (typeof value === "string") notes[key] = value;
    else if (value !== undefined) problems.push(`${key} must be text`);
  }
  const texts = (key: "functions" | "errors"): Record<string, string> => {
    const value = raw[key] ?? {};
    if (isObject(value) && Object.values(value).every((text) => typeof text === "string")) {
      return value as Record<string, string>;
    }
    problems.push(`${key} must map names to text`);
    return {};
  };
  notes.functions = texts("functions");
  for (const id of Object.keys(notes.functions)) {
    if (!byId.has(id)) problems.push(`no function ${id}`);
  }
  notes.errors = texts("errors");
  const thrown = new Set(facts.flatMap((item) => item.raises.map((raise) => raise.error)));
  for (const name of Object.keys(notes.errors)) {
    if (!thrown.has(name)) problems.push(`nothing throws ${name}`);
  }
  for (const [key, change] of [
    ["links", add],
    ["cuts", remove],
  ] as const) {
    const entries = raw[key] ?? [];
    if (!Array.isArray(entries)) {
      problems.push(`${key} must be a list`);
      continue;
    }
    notes[key] = entries as unknown[];
    problems.push(...notes[key].flatMap((entry) => applyChange(entry, byId, change) ?? []));
  }
  if (problems.length > 0) throw new NotesError(problems.map((item) => `- ${item}`).join("\n"));
  return notes;
}

type Change = (sites: Site[], to: string, why: string) => boolean;

function applyChange(entry: unknown, byId: Map<string, Facts>, change: Change): string | null {
  if (!isObject(entry) || Object.keys(entry).sort().join() !== "from,line,to,why") {
    return `a link or a cut needs exactly from, line, to and why: ${JSON.stringify(entry)}`;
  }
  const { from, line, to, why } = entry as { from: string; line: number; to: string; why: string };
  for (const id of [from, to]) if (!byId.has(id)) return `no function ${id}`;
  const sites = byId.get(from)!.sites.filter((site) => site.line === line);
  return change(sites, to, String(why)) ? null : `${from} has no such call on line ${line}`;
}

const add: Change = (sites, to, why) => {
  // Several calls on a line: the one the parser could not follow is the one to link.
  const site = sites.find((item) => item.open) ?? sites[0];
  if (!site) return false;
  site.to.push(to);
  site.why = why;
  return true;
};

const remove: Change = (sites, to) => {
  const found = sites.filter((site) => site.to.includes(to));
  for (const site of found) site.to = site.to.filter((id) => id !== to);
  return found.length > 0;
};
