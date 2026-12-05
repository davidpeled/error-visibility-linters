import type { TSESLint } from "@typescript-eslint/utils";

/**
 * Shared, plugin-wide settings, read from `settings.errorVisibility` in the user's ESLint config:
 *
 * ```js
 * export default [{ settings: { errorVisibility: { loggers: ["logger", "audit"] } } }];
 * ```
 */
export interface ErrorVisibilitySettings {
  /**
   * Names of logger objects. A call `<object>.<method>(...)` is a log call when the last name of `<object>`
   * (`logger`, `this.logger`, `this.#log`, `ctx.log`) is one of these. Compared without case and leading `_`.
   */
  loggers?: string[];
  /** Logger methods that write a log entry. */
  logMethods?: string[];
}

export const DEFAULT_LOGGERS: readonly string[] = ["logger", "log"];

export const DEFAULT_LOG_METHODS: readonly string[] = [
  "fatal",
  "critical",
  "error",
  "exception",
  "warn",
  "warning",
  "info",
  "debug",
  "trace",
  "log",
];

export interface ResolvedSettings {
  loggers: ReadonlySet<string>;
  logMethods: ReadonlySet<string>;
}

const cache = new WeakMap<object, ResolvedSettings>();
const DEFAULTS = resolve({});

/** Lower-case and drop leading `_` / `#`, so `_logger`, `#logger` and `Logger` compare equal. */
export function normalizeName(name: string): string {
  return name.replace(/^[_#]+/, "").toLowerCase();
}

function stringList(value: unknown, key: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`settings.errorVisibility.${key} must be an array of strings.`);
  }
  return value;
}

function resolve(raw: Record<string, unknown>): ResolvedSettings {
  const unknown = Object.keys(raw).filter((key) => key !== "loggers" && key !== "logMethods");
  if (unknown.length > 0) {
    throw new Error(
      `settings.errorVisibility has unknown key(s): ${unknown.join(", ")}. Allowed: loggers, logMethods.`,
    );
  }
  const loggers = stringList(raw["loggers"], "loggers") ?? DEFAULT_LOGGERS;
  const logMethods = stringList(raw["logMethods"], "logMethods") ?? DEFAULT_LOG_METHODS;
  return {
    loggers: new Set(loggers.map(normalizeName)),
    logMethods: new Set(logMethods),
  };
}

/** `settings.errorVisibility`, resolved against the defaults once per settings object. */
export function getSettings(
  context: Readonly<TSESLint.RuleContext<string, readonly unknown[]>>,
): ResolvedSettings {
  const raw = context.settings["errorVisibility"];
  if (raw === undefined) return DEFAULTS;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("settings.errorVisibility must be an object.");
  }
  let resolved = cache.get(raw);
  if (!resolved) {
    resolved = resolve(raw as Record<string, unknown>);
    cache.set(raw, resolved);
  }
  return resolved;
}
