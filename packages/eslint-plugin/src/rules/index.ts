import type { TSESLint } from "@typescript-eslint/utils";
import type { ErrorVisibilityRuleDocs } from "../utils/create-rule.js";
import { logErrorObject } from "./log-error-object.js";
import { noBroadCatch } from "./no-broad-catch.js";
import { noConsoleError } from "./no-console-error.js";
import { noEmptyCatch } from "./no-empty-catch.js";
import { noGenericError } from "./no-generic-error.js";
import { noSwallowedError } from "./no-swallowed-error.js";
import { requireErrorCause } from "./require-error-cause.js";
// new-rule: imports

/**
 * Registry of every rule in the plugin, keyed by rule name.
 *
 * Add new rules with `npm run new-rule <rule-name>`, which creates the rule,
 * its test and its doc, and registers it here.
 */
export type ErrorVisibilityRule = TSESLint.RuleModule<
  string,
  readonly unknown[],
  ErrorVisibilityRuleDocs
>;

export const rules: Record<string, ErrorVisibilityRule> = {
  "log-error-object": logErrorObject,
  "no-broad-catch": noBroadCatch,
  "no-console-error": noConsoleError,
  "no-empty-catch": noEmptyCatch,
  "no-generic-error": noGenericError,
  "no-swallowed-error": noSwallowedError,
  "require-error-cause": requireErrorCause,
  // new-rule: entries
};
