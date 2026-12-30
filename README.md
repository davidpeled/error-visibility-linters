# Error Visibility Linters

[![CI](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml)
[![Security](https://github.com/davidpeled/error-visibility-linters/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/davidpeled/error-visibility-linters/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A monorepo of linting packages that keep **errors visible**: a failure should never disappear, lose its cause or
stack trace, or be logged as a line of text nobody can search for.

| Package                                                    | Language   | Version                                                                                                                             | Changelog                                           | Description                                  |
| ---------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------- |
| [`eslint-plugin-error-visibility`](packages/eslint-plugin) | TypeScript | [![npm](https://img.shields.io/npm/v/eslint-plugin-error-visibility)](https://www.npmjs.com/package/eslint-plugin-error-visibility) | [CHANGELOG](packages/eslint-plugin/CHANGELOG.md)    | ESLint plugin                                |
| [`flake8-error-visibility`](packages/python-plugin)        | Python     | [![PyPI](https://img.shields.io/pypi/v/flake8-error-visibility)](https://pypi.org/project/flake8-error-visibility/)                 | [CHANGELOG](packages/python-plugin/CHANGELOG.md)    | flake8 plugin and `erv-lint` CLI, same rules |
| [`ErrorVisibility.Analyzers`](packages/csharp-analyzers)   | C#         | [![NuGet](https://img.shields.io/nuget/v/ErrorVisibility.Analyzers)](https://www.nuget.org/packages/ErrorVisibility.Analyzers)      | [CHANGELOG](packages/csharp-analyzers/CHANGELOG.md) | Roslyn analyzers (NuGet), same rules         |

## Rules

Every package implements the same rules, with the same names and codes:

| Code   | Rule                                                                   | What it reports                                                                 | Recommended |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------- |
| ERV001 | [no-empty-catch](docs/eslint-plugin/rules/no-empty-catch.md)           | A `catch` / `except` with no code                                               | error       |
| ERV002 | [no-swallowed-error](docs/eslint-plugin/rules/no-swallowed-error.md)   | A handler that never uses the error and never throws                            | error       |
| ERV003 | [no-broad-catch](docs/eslint-plugin/rules/no-broad-catch.md)           | Catching everything and handling every error the same way                       | warn        |
| ERV004 | [require-error-cause](docs/eslint-plugin/rules/require-error-cause.md) | A new error thrown from a handler without the caught one as its cause           | error       |
| ERV005 | [log-error-object](docs/eslint-plugin/rules/log-error-object.md)       | Logging a caught error as text (`error.message`, `str(e)`), losing its stack    | error       |
| ERV006 | [no-generic-error](docs/eslint-plugin/rules/no-generic-error.md)       | Throwing a plain `Error` / `Exception` instead of a type that names the failure | warn        |
| ERV007 | [no-console-error](docs/eslint-plugin/rules/no-console-error.md)       | Reporting a caught error through the console instead of the logger              | warn        |

Each language's doc pages ([Python](docs/python-plugin/rules), [C#](docs/csharp-analyzers/rules)) cover its own
syntax and options. The rules read syntax only: no type information, no build of the project.

All three packages are **pre-1.0** (0.x). Until 1.0, a minor version may change what a rule reports or rename
a setting, and the changelog says so; a patch version only fixes bugs. Rule names and codes (`ERV001` to
`ERV007`) do not change. See [CONTRIBUTING.md](CONTRIBUTING.md#versioning).

Adding the Python linter to your own project: [docs/python-plugin/getting-started.md](docs/python-plugin/getting-started.md).
Adding the C# analyzers: [docs/csharp-analyzers/getting-started.md](docs/csharp-analyzers/getting-started.md).

## Error trees

Each package also has `erv-tree`, which draws how errors travel through a project: a call tree on one HTML page, where
every node opens the file, function or line in your editor. Play an error to watch it go up, handler by handler,
until somebody deals with it (the animation is optional).

[![A failed payment in the example service](docs/error-tree/typescript.png)](docs/error-tree/README.md)

An AI assistant can draw it for you, and add the calls a parser cannot follow: see the skills below, and
[docs/error-tree](docs/error-tree/README.md) for the options and limits.

## AI assistant plugins

This repository is also a plugin marketplace for [Claude Code](https://code.claude.com/docs/en/discover-plugins)
and [GitHub Copilot](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-finding-installing).
Each plugin has two skills. The first installs one linter in your project, points it at your logger and sets how
strictly it fails. It recommends the **recommended** level (swallowed errors, lost causes and text-only logs fail;
the style rules warn); pick strict or warn instead.

| Plugin                    | Skill                           | What it does                                                              |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `error-visibility-eslint` | `setup-error-visibility-eslint` | `eslint-plugin-error-visibility` in a flat ESLint config                  |
|                           | `visualize-errors-eslint`       | Draws how an error travels through TypeScript or JavaScript code          |
| `error-visibility-python` | `setup-error-visibility-python` | `flake8-error-visibility` with flake8 or `erv-lint`                       |
|                           | `visualize-errors-python`       | The same for Python                                                       |
| `error-visibility-csharp` | `setup-error-visibility-csharp` | `ErrorVisibility.Analyzers` and `dotnet_diagnostic.ERV00N.severity` lines |
|                           | `visualize-errors-csharp`       | The same for C#                                                           |

**Claude Code.** Add the marketplace once, then install the plugins you need:

```sh
/plugin marketplace add davidpeled/error-visibility-linters
/plugin install error-visibility-eslint@error-visibility-linters
/plugin install error-visibility-python@error-visibility-linters
/plugin install error-visibility-csharp@error-visibility-linters
```

The same works from a shell with `claude plugin marketplace add ...` and `claude plugin install ...`. Then ask
"set up the error visibility linter in this project", or run the skill directly:
`/error-visibility-eslint:setup-error-visibility-eslint recommended`. For an error tree, ask "show me how
PaymentFailedError travels" or paste a stack trace.

To offer the marketplace to everyone working in a repository, add it to that repository's
`.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "error-visibility-linters": {
      "source": { "source": "github", "repo": "davidpeled/error-visibility-linters" }
    }
  },
  "enabledPlugins": { "error-visibility-eslint@error-visibility-linters": true }
}
```

**GitHub Copilot CLI.** Copilot reads the same marketplace file:

```sh
copilot plugin marketplace add davidpeled/error-visibility-linters
copilot plugin install error-visibility-eslint@error-visibility-linters
```

Inside a session, `/plugin marketplace add davidpeled/error-visibility-linters` and
`/plugin install error-visibility-eslint@error-visibility-linters` do the same. Swap in `error-visibility-python`
or `error-visibility-csharp` for the other linters.

**GitHub Copilot in VS Code.** Run **Chat: Manage Plugin Marketplaces** from the Command Palette, choose
**Add Marketplace...** and enter `davidpeled/error-visibility-linters`. Then open the chat customizations,
search for `error-visibility` and install the plugin you need. **Chat: Install Plugin from Source** with
`davidpeled/error-visibility-linters` also works without adding the marketplace.

The marketplace is `.claude-plugin/marketplace.json` and the plugins are in [`plugins/`](plugins);
`npm run check:marketplace` checks that they agree.

## Requirements

- Node.js 22.18+ (the current LTS is recommended; `.nvmrc` points nvm/fnm at it)
- npm 10+ (ships with Node)
- For the Python plugin: Python 3.11+ and [uv](https://docs.astral.sh/uv/) (see [CONTRIBUTING.md](CONTRIBUTING.md#setup))
- For the C# analyzers: the [.NET 10 SDK](https://dotnet.microsoft.com/download) (see [CONTRIBUTING.md](CONTRIBUTING.md#setup))

## Getting started

```sh
npm install
npm run check   # build, package size, format, lint, typecheck, tests + coverage
```

The repo is an [Nx](https://nx.dev) workspace: each package is an Nx project (`project.json`) with the same
targets (`format-check`, `lint`, `typecheck`, `build`, `test`, `package`, `bench`), whatever its language.
`npx nx affected -t test` runs only the tests a change reaches, `npx nx run python-plugin:test` runs one
package's, and results are cached locally. See [CONTRIBUTING.md](CONTRIBUTING.md#nx).

## Scripts

| Command                     | What it does                                             |
| --------------------------- | -------------------------------------------------------- |
| `npm run build`             | Build the ESLint plugin to `dist/`                       |
| `npm run test`              | Run the ESLint plugin's tests with coverage (Vitest)     |
| `npm run typecheck`         | Type-check the ESLint plugin and the TS example service  |
| `npm run lint` / `lint:fix` | Lint the repo's TypeScript and scripts                   |
| `npm run affected`          | Run the checks of every package a change reaches (Nx)    |
| `npm run check:all`         | Run every package's checks (needs uv and the .NET SDK)   |
| `npm run graph`             | Show the Nx project graph                                |
| `npm run format`            | Format with Prettier                                     |
| `npm run new-rule <name>`   | Scaffold a new ESLint rule (source, test, doc, registry) |
| `npm run audit`             | Check dependencies for known vulnerabilities (CVEs)      |
| `npm run check:licenses`    | Check dependency licenses against the allow-lists        |
| `npm run check:size`        | Check the npm package size budget (after a build)        |
| `npm run check:changelogs`  | Check every package's CHANGELOG.md against its version   |
| `npm run check:marketplace` | Check the AI assistant plugin marketplace and its skills |
| `npm run build:error-tree`  | Build the error tree page and copy it into each package  |
| `npm run changeset`         | Record a release note for a package change               |
| `npm run release`           | Build and publish changed packages to npm                |

## Layout

```
docs/
  architecture/      Design docs (eslint-plugin.md, python-plugin.md, csharp-analyzers.md)
  eslint-plugin/     ESLint plugin docs (rules/: one page per rule)
  python-plugin/     Python plugin docs (getting-started.md, rules/: one page per rule)
  csharp-analyzers/  C# analyzers docs (getting-started.md, rules/: one page per rule)
  error-tree/        erv-tree docs: options, how to read the page, limits
examples/
  typescript/        Example service whose error handling passes every rule, plus one broken file per rule (test fixtures)
  python/            The same for the Python plugin
  csharp/            The same for the C# analyzers
plugins/             Claude Code and GitHub Copilot plugins (a setup and an error tree skill per linter), listed in .claude-plugin/
packages/
  eslint-plugin/     ESLint plugin (npm workspace)
  python-plugin/     flake8 plugin and erv-lint CLI (Python, uv; not an npm workspace)
  csharp-analyzers/  Roslyn analyzers NuGet package (.NET; not an npm workspace)
tools/error-tree/    The error tree page, one source for the three languages
.changeset/          Versioning and changelogs (Changesets)
.github/workflows/   CI (check, benchmark, Python checks, C# checks), Security (npm audit, pip-audit, NuGet audit, dependency review, CodeQL, licenses, OSV), Release (Changesets + npm publish), Release (Python plugin, PyPI) and Release (C# analyzers, nuget.org)
```

New packages go in `packages/<name>` and are picked up automatically by the `workspaces` field in the root `package.json`.
Add a reference to the root `tsconfig.json` for each new TypeScript package.

## Releasing

Each package is versioned and released on its own, with the same version scheme and changelog layout
([CONTRIBUTING.md](CONTRIBUTING.md#versioning)):

| Package                                             | Version in                                    | Changelog entry                       | Released by                                    |
| --------------------------------------------------- | --------------------------------------------- | ------------------------------------- | ---------------------------------------------- |
| `eslint-plugin-error-visibility`                    | `packages/eslint-plugin/package.json`         | a changeset (`npm run changeset`)     | merging the "chore: version packages" PR (npm) |
| `flake8-error-visibility`                           | `packages/python-plugin/pyproject.toml`       | `## Unreleased` in its `CHANGELOG.md` | a `python-v<version>` tag (PyPI)               |
| `ErrorVisibility.Analyzers`, `ErrorVisibility.Tree` | `<Version>` in both `.csproj` files, the same | `## Unreleased` in its `CHANGELOG.md` | a `csharp-v<version>` tag (nuget.org)          |

See [CONTRIBUTING.md](CONTRIBUTING.md#release-process) for the steps.

## Architecture

The design and the decisions behind each rule are in
[docs/architecture/eslint-plugin.md](docs/architecture/eslint-plugin.md). What changes for Python is in
[docs/architecture/python-plugin.md](docs/architecture/python-plugin.md), and for C# in
[docs/architecture/csharp-analyzers.md](docs/architecture/csharp-analyzers.md).

## Next goals

What is planned, roughly in order. Pick an unchecked item, open an issue to say you are on it, and
tick it in the PR that finishes it.

### Publish the packages

`eslint-plugin-error-visibility` 0.1.0 is on npm and `ErrorVisibility.Analyzers` 0.1.0 on nuget.org, both
released with trusted publishing. The Python plugin is next; the one-time setup is in
[CONTRIBUTING.md](CONTRIBUTING.md#python-plugin-release).

- [x] npm: publish `eslint-plugin-error-visibility` 0.1.0, then switch to trusted publishing.
- [ ] PyPI: add a pending trusted publisher for `flake8-error-visibility`, then tag `python-v0.1.0`
      ([details](CONTRIBUTING.md#python-plugin-release)).
- [x] nuget.org: add a trusted publishing policy for `ErrorVisibility.Analyzers`, then release `csharp-v0.1.0`.

### Rules

- [ ] `no-log-and-rethrow`: logging an error and rethrowing it, so it is logged twice (parked: decide which of
      the two places should own the log line, and how to tell a context-adding log apart).
- [ ] Code fixes where a fix is unambiguous: `throw ex;` to `throw;` (C#), add `from error` (Python), add
      `{ cause: error }` (TypeScript).
- [ ] Settle the open questions in each design doc (type-aware variants, SARIF output for `erv-lint`).
- [ ] Ship a pre-commit hook (`.pre-commit-hooks.yaml`) for `erv-lint`.
- [ ] Benchmark on real services, not only generated files.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, adding rules, CI and the release process.
Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Author

Created and maintained by David ([@davidpeled](https://github.com/davidpeled)). See [AUTHORS.md](AUTHORS.md)
for contributors and [NOTICE](NOTICE) for third-party acknowledgements.

## License

[MIT](LICENSE) © 2026 David
