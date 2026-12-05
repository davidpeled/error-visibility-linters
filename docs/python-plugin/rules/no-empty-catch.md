# ERV001 no-empty-catch

Disallow `except` clauses that only `pass`.

ESLint counterpart: [`error-visibility/no-empty-catch`](../../eslint-plugin/rules/no-empty-catch.md).

## Rule details

An `except` clause whose body is only `pass`, `...` or a string runs nothing: the operation fails, nothing is
logged, and the code carries on as if it had worked. A comment does not count as code.

Log the error with context, re-raise it, or handle it in code. To ignore an error on purpose, say so in code
(`found = False`) or list its type in `allowed_types`.

Examples of **incorrect** code:

```python
try:
    settings = json.loads(raw)
except ValueError:
    pass
```

Examples of **correct** code:

```python
try:
    settings = json.loads(raw)
except ValueError:
    logger.warning("settings are not valid JSON, using defaults", exc_info=True)
```

## Options

```toml
[tool.error-visibility.rules.no-empty-catch]
allowed_types = ["StopIteration"]
```

- `allowed_types` (default `[]`): exception types (last name, as written) that may be caught with an empty
  clause. A clause is skipped only when every type it catches is allowed.
