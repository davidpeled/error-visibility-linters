# flake8-error-visibility: design

Only what differs from the [ESLint plugin's design](eslint-plugin.md).

## Front ends

The rules run in one engine (`checker.py`) with two front ends: a flake8 plugin (`plugin.py`, entry point `ERV`)
and a standalone CLI (`erv-lint`) for projects that use Ruff, which has no plugin API. flake8 is an optional
extra; the package has no runtime dependencies.

## Handlers

A handler is an `except` clause. Python has no promise `.catch`. `index_tree` walks statement blocks only
(`body`, `orelse`, `finalbody`, `handlers`, match `cases`) to find handlers, which is much faster than
`ast.walk`; each `Handler` caches its node views (with and without nested scopes and nested handlers), so the
rules share one walk per handler, as in ESLint.

## Rule differences

| Rule   | Difference                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| ERV002 | `logger.exception(...)` and `exc_info=` count as using the error without naming it. `with suppress(...)` is reported too.                   |
| ERV003 | Telling errors apart means `isinstance(error, ...)`. Bare `except:` counts as broad.                                                        |
| ERV004 | The cause is `raise ... from error`. `from None` is reported: it hides the original on purpose.                                             |
| ERV005 | Passing the error is not enough: `logging` formats arguments into the message. The call must be `logger.exception(...)` or pass `exc_info`. |
| ERV006 | Generic types are `Exception` and `BaseException`, raised with or without a call.                                                           |
| ERV007 | Reported calls are `print`, `pprint`, `traceback.print_exc` and friends, and `sys.stderr.write`, not a `console` object.                    |

## Settings

`[tool.error-visibility]` in the nearest `pyproject.toml`: `loggers`, `log_methods`, `select`, `ignore`, and rule
options under `rules.<rule-name>`. An unknown key or a wrong type is reported as `ERV000` on the first line of the
file, so a typo does not silently turn a check off. The `logging` module itself is a default logger name.

## Suppressions

`# noqa: ERV00N` works in both front ends. flake8 handles it in the plugin; `erv-lint` implements the same
syntax.
