---
name: setup-error-visibility-eslint
description: Add eslint-plugin-error-visibility to a TypeScript or JavaScript project, point it at the project's logger, and set how strictly its rules fail (recommended, strict or warn). Use when the user wants lint rules against swallowed errors, lost causes and stack traces, or to change how strictly the error-visibility/* rules fail.
argument-hint: "[recommended|strict|warn]"
---

# Set up the error visibility ESLint plugin

[`eslint-plugin-error-visibility`](https://www.npmjs.com/package/eslint-plugin-error-visibility) checks that
errors stay visible: no empty or swallowing `catch` blocks, causes kept when errors are wrapped, errors logged as
objects (with their stack) and through the logger, and error classes that name the failure. Full docs:
https://github.com/davidpeled/error-visibility-linters/tree/main/packages/eslint-plugin

Work through the steps in order. Every step should leave the project's lint run working.

## 1. Choose the level

If the user already named a level (in their request or as an argument), use it. Otherwise ask once, and
recommend **recommended**:

| Level                   | What happens                                                                              | When to pick it                           |
| ----------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------- |
| `recommended` (default) | Swallowed errors, lost causes and text-only logs fail the run; the style rules only warn. | Most projects.                            |
| `strict`                | Every rule fails the run.                                                                 | New code, or once the warnings are fixed. |
| `warn`                  | Everything is printed, nothing fails (unless `--max-warnings`).                           | Adopting the rules in a large codebase.   |

The user can also turn single rules `off` while they fix them, whichever level they pick.

## 2. Inspect the project

Before changing anything, find out:

- **Package manager**: `pnpm-lock.yaml` means pnpm, `yarn.lock` yarn, `bun.lockb`/`bun.lock` bun, otherwise npm.
  In a monorepo, install into the package that holds the code (or the root, if lint config lives there).
- **ESLint version and config**: the plugin needs ESLint 9 or 10 with a flat config (`eslint.config.js`,
  `.mjs`, `.cjs` or `.ts`). If the project still uses `.eslintrc*`, stop and tell the user it must migrate to a
  flat config first (`npx @eslint/migrate-config .eslintrc.json`); do not migrate without their go-ahead.
- **TypeScript parsing**: for `.ts` files there must be a config that parses TypeScript, usually
  `typescript-eslint`. If none is set up, add `typescript-eslint` too.
- **Logger**: find how the code logs (`logger.error(...)`, `this.log.warn(...)`, `ctx.logger`, pino, winston).
  Note the object names and methods that are not in the defaults below.

## 3. Install

```sh
npm install --save-dev eslint-plugin-error-visibility   # or: pnpm add -D / yarn add -D / bun add -d
```

## 4. Add the plugin to the flat config

```js
// eslint.config.js
import errorVisibility from "eslint-plugin-error-visibility";
import tseslint from "typescript-eslint";

export default [
  ...tseslint.configs.recommended, // whatever the project already has
  errorVisibility.configs.recommended,
];
```

For **strict** or **warn**, add this right after it, with `"error"` or `"warn"`:

```js
  {
    rules: Object.fromEntries(
      Object.keys(errorVisibility.rules).map((rule) => [`error-visibility/${rule}`, "error"]),
    ),
  },
```

Keep the project's existing style (CommonJS, `defineConfig`, TypeScript config file) rather than rewriting the file.

## 5. Point it at the logger

A log call is `<object>.<method>(...)` where the last name of `<object>` is a logger. The defaults are the
objects `logger` and `log` (any case, leading `_` ignored, so `this.logger` and `this._log` count) and the methods
`fatal`, `critical`, `error`, `exception`, `warn`, `warning`, `info`, `debug`, `trace`, `log`. If the project's
names differ, set them (each list replaces the default):

```js
  { settings: { errorVisibility: { loggers: ["logger", "log", "audit"] } } },
```

## 6. Run it and report

Run the project's lint script (or `npx eslint .`). Then tell the user:

- the level you set and where (file and lines);
- how many `error-visibility/*` problems were found, grouped by rule;
- any settings you added for their logger.

Do not fix the reported problems unless the user asks: each one is a decision about how that failure should be
handled. If there are many, suggest fixing in this order: `no-empty-catch` and `no-swallowed-error` (failures
nobody sees), `require-error-cause` and `log-error-object` (lost stacks), then `no-console-error`,
`no-generic-error` and `no-broad-catch`.
