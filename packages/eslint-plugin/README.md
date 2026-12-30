# eslint-plugin-error-visibility

[![npm](https://img.shields.io/npm/v/eslint-plugin-error-visibility)](https://www.npmjs.com/package/eslint-plugin-error-visibility)
[![CI](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/davidpeled/error-visibility-linters/blob/main/LICENSE)

ESLint rules that keep errors visible: no empty or swallowing `catch` blocks, causes kept when errors are
wrapped, errors logged as objects (with their stack) and through the logger, and error classes that name the
failure.

> **Pre-1.0.** Until 1.0, a minor version may change what a rule reports or rename a setting (the
> [changelog](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/eslint-plugin/CHANGELOG.md) says so); a patch version only fixes bugs. Rule names and codes stay the same.

## Install

```sh
npm install --save-dev eslint-plugin-error-visibility eslint
```

Requires ESLint 9 or 10 (flat config). No type information needed: the rules read syntax only.

## Usage

```js
// eslint.config.js
import errorVisibility from "eslint-plugin-error-visibility";
import tseslint from "typescript-eslint";

export default [
  ...tseslint.configs.recommended, // any config that parses TypeScript (or none, for plain JavaScript)
  errorVisibility.configs.recommended,
];
```

See [`examples/typescript/ordering-service`](../../examples/typescript/ordering-service) for a complete service
that passes every rule.

### Settings

The rules that look at log calls share `settings.errorVisibility`. Every field is optional:

```js
{
  settings: {
    errorVisibility: {
      // A call `<object>.<method>(...)` is a log call when the last name of <object> is one of these
      // (compared without case and leading _ or #): logger.error, this.logger.warn, this.#log.info, ctx.log.debug.
      loggers: ["logger", "log"],
      logMethods: ["fatal", "critical", "error", "exception", "warn", "warning", "info", "debug", "trace", "log"],
    },
  },
}
```

Each list replaces the default. To turn on a single rule instead of the preset:

```js
import errorVisibility from "eslint-plugin-error-visibility";

export default [
  {
    plugins: { "error-visibility": errorVisibility },
    rules: { "error-visibility/no-swallowed-error": "error" },
  },
];
```

## Rules

<!-- Keep this table in sync with src/rules/index.ts -->

| Code   | Rule                                                                           | Description                                                                                  | Recommended |
| ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------- |
| ERV001 | [`no-empty-catch`](../../docs/eslint-plugin/rules/no-empty-catch.md)           | No `catch` blocks without code (a comment is not code)                                       | error       |
| ERV002 | [`no-swallowed-error`](../../docs/eslint-plugin/rules/no-swallowed-error.md)   | Handlers (`catch`, promise `.catch`) use the error or throw                                  | error       |
| ERV003 | [`no-broad-catch`](../../docs/eslint-plugin/rules/no-broad-catch.md)           | A `catch` that handles the error tells errors apart (`instanceof`, `error.code`) or rethrows | warn        |
| ERV004 | [`require-error-cause`](../../docs/eslint-plugin/rules/require-error-cause.md) | A new error thrown from a handler passes `{ cause: error }`                                  | error       |
| ERV005 | [`log-error-object`](../../docs/eslint-plugin/rules/log-error-object.md)       | Logging a caught error passes the error, not only `error.message` or its text                | error       |
| ERV006 | [`no-generic-error`](../../docs/eslint-plugin/rules/no-generic-error.md)       | No `throw new Error(...)`: throw a class that names the failure                              | warn        |
| ERV007 | [`no-console-error`](../../docs/eslint-plugin/rules/no-console-error.md)       | Handlers report errors through the logger, not `console`                                     | warn        |

The codes are shared with the [Python](https://github.com/davidpeled/error-visibility-linters/tree/main/packages/python-plugin) and
[C#](https://github.com/davidpeled/error-visibility-linters/tree/main/packages/csharp-analyzers) packages, which implement the same rules.

## Error tree

![How a failed payment travels through the example service](https://github.com/davidpeled/error-visibility-linters/raw/main/docs/error-tree/typescript.png)

```sh
npx erv-tree src --error PaymentFailedError   # writes error-tree.html
```

Draws how errors travel through the project, as a call tree on one HTML page: play an error to watch it go up to its
handler, and click a node to open the file, function or line in your editor. The
[docs](https://github.com/davidpeled/error-visibility-linters/tree/main/docs/error-tree) have the options, and an AI assistant skill that also follows the calls a
parser cannot.

## Performance

The rules walk each error handler's body once per lint run (the walk is shared by every rule), and nothing else.
On generated repositories where every file is error handling they take about 0.12 ms per file, 1.4 ms per 1,000
lines, about 6% of the time ESLint spends parsing the same files. See [bench/BASELINE.md](bench/BASELINE.md).

```sh
npm run bench                                     # generated repos: 100, 1,000 and 5,000 files
npm run bench -- --sizes 2000x150 --runs 5        # <files>x<lines per file>
npm run bench -- --path ../my-service             # any real repository (all .ts/.tsx files)
npm run bench -- --budget 5 --out bench-results   # fail above 5 ms of rule time per 1,000 lines
```

CI runs it on every pull request (job "Rule performance"), posts the table to the job summary and uploads it as
an artifact.

## Development

```sh
npm run new-rule <rule-name>   # from the repo root or this folder
npm test
npm run build
```

`new-rule` creates:

- `src/rules/<name>.ts`: the rule, built with `createRule` (typed options and messages, docs URL)
- `tests/rules/<name>.test.ts`: a `RuleTester` suite (typescript-eslint parser, runs in Vitest)
- `docs/eslint-plugin/rules/<name>.md` (repo root): the rule's documentation page

and registers the rule in `src/rules/index.ts`. Set `meta.docs.recommended` to `"error"` or `"warn"` to add a rule
to the `recommended` config. Rules find handlers with `handlerListeners` and walk them with `find` from
`src/utils/handlers.ts`.

`tests/plugin.test.ts` checks that every registered rule has a doc and a test. Rule docs live in
[`docs/eslint-plugin/rules/`](../../docs/eslint-plugin/rules) at the repo root.

## Structure

```
src/
  index.ts             Plugin entry: meta, rules, configs
  rules/index.ts       Rule registry
  configs/             Preset configs (recommended)
  utils/create-rule.ts Rule factory (RuleCreator)
  utils/settings.ts    `settings.errorVisibility` types, defaults and resolution
  utils/handlers.ts    Error handlers, log-call detection, the shared walk
tests/
  setup-rule-tester.ts RuleTester wired to Vitest
  plugin.test.ts       Plugin shape tests
  settings.test.ts     settings.errorVisibility
  examples.test.ts     The example service passes; each violation file reports its rule
scripts/new-rule.ts    Rule generator
```

## Author and license

Created by David ([@davidpeled](https://github.com/davidpeled)). [MIT](LICENSE) licensed.
