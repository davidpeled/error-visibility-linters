import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import plugin from "../src/index.js";

function lint(code: string, settings: unknown): Linter.LintMessage[] {
  return new Linter({ configType: "flat" }).verify(code, [
    {
      plugins: { "error-visibility": plugin as never },
      rules: { "error-visibility/log-error-object": "error" },
      settings: { errorVisibility: settings },
    },
  ]);
}

const code = "try { run(); } catch (error) { audit.record(error.message); }";

describe("settings.errorVisibility", () => {
  it("uses the defaults when the settings are left out", () => {
    expect(lint(code, undefined)).toEqual([]);
    expect(lint("try { run(); } catch (e) { logger.error(e.message); }", undefined)).toHaveLength(
      1,
    );
  });

  it("reads loggers and logMethods, once per settings object", () => {
    const settings = { loggers: ["Audit"], logMethods: ["record"] };
    expect(lint(code, settings)).toHaveLength(1);
    expect(lint(code, settings)).toHaveLength(1);
  });

  it.each([
    [[], "settings.errorVisibility must be an object."],
    ["logger", "settings.errorVisibility must be an object."],
    [null, "settings.errorVisibility must be an object."],
    [
      { logger: ["x"] },
      "settings.errorVisibility has unknown key(s): logger. Allowed: loggers, logMethods.",
    ],
    [{ loggers: "logger" }, "settings.errorVisibility.loggers must be an array of strings."],
    [{ logMethods: [1] }, "settings.errorVisibility.logMethods must be an array of strings."],
  ])("rejects %j", (settings, message) => {
    expect(() => lint(code, settings)).toThrow(message);
  });
});
