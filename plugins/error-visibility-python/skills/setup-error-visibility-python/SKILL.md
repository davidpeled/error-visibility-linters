---
name: setup-error-visibility-python
description: Add flake8-error-visibility (flake8 plugin or erv-lint CLI) to a Python project, point it at the project's logger, and choose which ERV rules fail the run. Use when the user wants lint rules against swallowed exceptions, lost causes and tracebacks in Python, or to change which ERV codes are enforced.
argument-hint: "[recommended|strict|warn]"
---

# Set up the error visibility flake8 plugin

[`flake8-error-visibility`](https://pypi.org/project/flake8-error-visibility/) checks that exceptions stay
visible: no empty or swallowing `except` clauses, `raise ... from` when wrapping, `logger.exception` (or
`exc_info`) when logging a caught exception, the logger instead of `print`, and exception types that name the
failure. It runs as a flake8 plugin (`ERV` codes) or as the standalone `erv-lint` CLI, for projects on Ruff.
Full docs: https://github.com/davidpeled/error-visibility-linters/tree/main/packages/python-plugin

## 1. Choose the level

flake8 has no warning level: a selected code fails the run. If the user already named a level, use it.
Otherwise ask once, and recommend **recommended**:

| Level                   | What runs                                                                 | When to pick it                           |
| ----------------------- | ------------------------------------------------------------------------- | ----------------------------------------- |
| `recommended` (default) | ERV001, ERV002, ERV004, ERV005 (failures nobody sees, lost tracebacks)    | Most projects.                            |
| `strict`                | Every ERV code, also ERV003 (broad catch), ERV006 and ERV007              | New code, or once the first set is clean. |
| `warn`                  | Every ERV code, reported without failing (`erv-lint ... \|\| true` in CI) | Adopting the rules in a large codebase.   |

## 2. Inspect the project

- **Tooling**: uv (`uv.lock`), Poetry (`poetry.lock`), pip with `requirements-dev.txt`, or another. Install into
  the dev dependencies the project already uses.
- **Linter**: flake8 (config in `setup.cfg`, `tox.ini`, `.flake8`) or Ruff only. With Ruff, use `erv-lint`.
- **Logger**: how the code logs (`logger = logging.getLogger(__name__)`, `self._log`, structlog, loguru). Note
  names that are not in the defaults below.

## 3. Install

```sh
uv add --dev "flake8-error-visibility[flake8]"     # flake8 plugin + erv-lint
uv add --dev flake8-error-visibility               # erv-lint only (Ruff projects)
```

(`pip install`, `poetry add --group dev` likewise.)

## 4. Set the level

With flake8, the plugin's codes are on as soon as it is installed. For **recommended**, add the others to the
existing ignore list (`extend-ignore = ERV003,ERV006,ERV007` in the flake8 config). With `erv-lint`, set it in
`pyproject.toml`:

```toml
[tool.error-visibility]
ignore = ["ERV003", "ERV006", "ERV007"]   # recommended; leave out for strict
```

Add `erv-lint src/` (or the project's source folder) to the same place the other linters run: CI, pre-commit, a
`make lint` target.

## 5. Point it at the logger

A log call is `<object>.<method>(...)` where the last name of `<object>` is a logger. Defaults: `logger`, `log`,
`logging` (any case, leading `_` ignored) and the standard `logging` methods. Add others:

```toml
[tool.error-visibility]
loggers = ["logger", "log", "logging", "audit"]
```

## 6. Run it and report

Run flake8 or `erv-lint`. Tell the user the level you set and where, how many problems were found grouped by
code, and the settings you added. Do not fix the problems unless asked; suggest fixing in code order (ERV001,
ERV002, then ERV004 and ERV005).
