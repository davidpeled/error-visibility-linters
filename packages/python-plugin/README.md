# flake8-error-visibility

[![PyPI](https://img.shields.io/pypi/v/flake8-error-visibility)](https://pypi.org/project/flake8-error-visibility/)
[![Python versions](https://img.shields.io/pypi/pyversions/flake8-error-visibility)](https://pypi.org/project/flake8-error-visibility/)
[![CI](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/davidpeled/error-visibility-linters/blob/main/LICENSE)

flake8 plugin and CLI that keep errors visible in Python: no empty or swallowing `except` clauses, causes
chained with `from`, tracebacks kept when errors are logged, and exception types that name the failure.

The Python counterpart of
[`eslint-plugin-error-visibility`](https://github.com/davidpeled/error-visibility-linters/tree/main/packages/eslint-plugin), with the same rules.

> **Pre-1.0.** Until 1.0, a minor version may change what a rule reports or rename a setting (the
> [changelog](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/python-plugin/CHANGELOG.md) says so); a patch version only fixes bugs. Rule names and codes stay the same.

## Install

```sh
pip install "flake8-error-visibility[flake8]"   # flake8 plugin + erv-lint CLI
pip install flake8-error-visibility             # erv-lint CLI only
```

Requires Python 3.11 or newer. With uv: `uv add --dev "flake8-error-visibility[flake8]"`.

## Usage

```sh
flake8 --select ERV src/   # through flake8 (rules switch on as soon as the plugin is installed)
erv-lint src/              # or standalone, e.g. in a Ruff-only project
```

Both read `[tool.error-visibility]` from the nearest `pyproject.toml` and print
`path:line:col: ERV00N message`. `# noqa: ERV003` suppresses a problem on that line in both.

Step-by-step adoption guide for an existing codebase:
[docs/python-plugin/getting-started.md](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/getting-started.md).
A complete service that passes every rule:
[examples/python/ordering-service](https://github.com/davidpeled/error-visibility-linters/tree/main/examples/python/ordering-service).

## Rules

| Code   | Rule                                                                                                                                    | What it checks                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ERV001 | [no-empty-catch](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/no-empty-catch.md)           | `except` clauses run some code, not only `pass`                                 |
| ERV002 | [no-swallowed-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/no-swallowed-error.md)   | `except` clauses use the error or re-raise; no `contextlib.suppress`            |
| ERV003 | [no-broad-catch](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/no-broad-catch.md)           | `except Exception` and bare `except` tell errors apart or re-raise              |
| ERV004 | [require-error-cause](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/require-error-cause.md) | A new exception raised in a handler chains the caught one with `from`           |
| ERV005 | [log-error-object](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/log-error-object.md)       | Logging a caught error keeps its traceback (`logger.exception`, `exc_info`)     |
| ERV006 | [no-generic-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/no-generic-error.md)       | No `raise Exception(...)`: raise a type that names the failure                  |
| ERV007 | [no-console-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/python-plugin/rules/no-console-error.md)       | Handlers report errors through the logger, not `print` or `traceback.print_exc` |

`ERV000` is reported at the top of a file when `[tool.error-visibility]` holds a value the plugin cannot use.

flake8 has no severities: every rule reports when selected. The ESLint plugin's recommended config has
ERV003, ERV006 and ERV007 as warnings; to start with the others only, use `--extend-ignore ERV003,ERV006,ERV007`
(or `ignore` below).

## Settings

Every key is optional:

```toml
[tool.error-visibility]
loggers = ["logger", "log", "logging"]   # names of logger objects (last name, without case or leading _)
log_methods = ["critical", "fatal", "exception", "error", "warning", "warn", "info", "debug", "log", "msg"]
select = []                              # erv-lint only; flake8 uses its own --select / --extend-ignore
ignore = []

[tool.error-visibility.rules.no-broad-catch]
broad_types = ["Exception", "BaseException"]
```

Each rule's options are listed on its doc page.

## Error tree

![How a failed payment travels through the example service](https://github.com/davidpeled/error-visibility-linters/raw/main/docs/error-tree/python.png)

```sh
erv-tree src --error PaymentFailedError   # writes error-tree.html
```

Draws how errors travel through the project, as a call tree on one HTML page: play an error to watch it go up to its
handler, and click a node to open the file, function or line in your editor. The
[docs](https://github.com/davidpeled/error-visibility-linters/tree/main/docs/error-tree) have the options, and an AI assistant skill that also follows the calls a
parser cannot.

## License

MIT. See [LICENSE](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/python-plugin/LICENSE) and [NOTICE](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/python-plugin/NOTICE).
