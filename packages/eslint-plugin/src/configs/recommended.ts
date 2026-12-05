import type { TSESLint } from "@typescript-eslint/utils";
import { rules } from "../rules/index.js";

/**
 * Every rule with a `meta.docs.recommended` severity, at that severity.
 */
export const recommendedRules: TSESLint.Linter.RulesRecord = Object.fromEntries(
  Object.entries(rules).flatMap(([name, rule]) => {
    const severity = rule.meta.docs?.recommended;
    return severity ? [[`error-visibility/${name}`, severity]] : [];
  }),
);
