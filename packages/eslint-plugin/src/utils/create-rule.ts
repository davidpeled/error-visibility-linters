import { ESLintUtils } from "@typescript-eslint/utils";

/**
 * Base URL for rule documentation.
 */
const DOCS_BASE_URL =
  "https://github.com/davidpeled/error-visibility-linters/blob/main/docs/eslint-plugin/rules";

export interface ErrorVisibilityRuleDocs {
  /** The severity the rule has in the `recommended` config, or `false` to leave it out. */
  recommended?: "error" | "warn" | false;
  /** Whether the rule needs type information (parserOptions.projectService). */
  requiresTypeChecking?: boolean;
}

/**
 * Factory for every rule in this plugin. Gives rules typed options,
 * typed message ids and a docs URL derived from the rule name.
 */
export const createRule = ESLintUtils.RuleCreator<ErrorVisibilityRuleDocs>(
  (name) => `${DOCS_BASE_URL}/${name}.md`,
);
