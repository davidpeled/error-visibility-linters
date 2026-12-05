# Adding error-visibility checks to a Python repository

This guide takes an existing Python codebase from "no checks" to "error handling checked in CI" with
[`flake8-error-visibility`](../../packages/python-plugin). Every step leaves the build green, so you can stop
at any point and keep what you have.

You need Python 3.11+. Settings are read from the nearest `pyproject.toml`.

## 1. Install

Pick the front end that matches your tooling. Both run the same rules.

| Your project uses      | Install                                               | Run                       |
| ---------------------- | ----------------------------------------------------- | ------------------------- |
| flake8                 | `flake8-error-visibility[flake8]` as a dev dependency | `flake8 --select ERV src` |
| Ruff, or no linter yet | `flake8-error-visibility` as a dev dependency         | `erv-lint src`            |

```sh
uv add --dev "flake8-error-visibility[flake8]"            # uv
poetry add --group dev "flake8-error-visibility[flake8]"  # Poetry
pip install "flake8-error-visibility[flake8]"             # pip (add it to requirements-dev.txt)
```

Ruff has no plugin system, so in a Ruff project run `erv-lint` next to `ruff check`. Ruff's own `S110`
(`try`-`except`-`pass`), `BLE001` (blind except) and `TRY` rules overlap with ERV001 and ERV003; keep whichever
you prefer and turn the other off.

## 2. See where you stand

```sh
erv-lint src
```

The output is `path:line:col: ERV00N message`. `erv-lint --list-rules` prints the seven rules; each has a page
under [rules/](rules).

## 3. Tell it about your logger

A call `<object>.<method>(...)` is a log call when the last name of `<object>` is a logger name and `<method>`
a log method. The defaults cover `logging` and most wrappers (`logger`, `log`, `logging`, `self._logger`). If your
logger is called something else:

```toml
# pyproject.toml
[tool.error-visibility]
loggers = ["logger", "log", "logging", "audit"]
log_methods = ["critical", "exception", "error", "warning", "info", "debug"]
```

Each list replaces the default.

## 4. Fix or baseline

Start with the error-level rules: ERV001, ERV002, ERV004 and ERV005 point at errors that disappear today. If
there are too many to fix at once, run only those and add the others later:

```toml
[tool.error-visibility]
select = ["ERV001", "ERV002", "ERV004", "ERV005"]
```

Silence a single line with `# noqa: ERV003` and a reason. A last-resort handler (the top of a worker loop or an
HTTP request handler) is the usual place for one.

## 5. Tune the rules

Rule options sit under `rules.<rule-name>`. All of them are lists of strings:

```toml
[tool.error-visibility.rules.no-swallowed-error]
allowed_types = ["StopIteration", "KeyboardInterrupt"]   # handlers for these may ignore the error

[tool.error-visibility.rules.no-generic-error]
generic_errors = ["Exception", "BaseException", "RuntimeError"]
```

Each rule page lists its options. A key the plugin does not know is reported as `ERV000` instead of being
ignored.

## 6. Run it in CI

```yaml
# .github/workflows/ci.yml
- run: uv run erv-lint src # or: uv run flake8 --select ERV src
```

With pre-commit:

```yaml
- repo: local
  hooks:
    - id: erv-lint
      name: erv-lint
      entry: erv-lint
      language: python
      types: [python]
      additional_dependencies: [flake8-error-visibility]
```

See [`examples/python/ordering-service`](../../examples/python/ordering-service) for a service that passes every
rule.
