# ERV002 no-swallowed-error

Disallow `except` clauses that neither use the error nor raise, and `contextlib.suppress`.

ESLint counterpart: [`error-visibility/no-swallowed-error`](../../eslint-plugin/rules/no-swallowed-error.md).

## Rule details

A handler that never reads the error and never raises swallows it: `return None` or a log line without the
error turns a failure into a normal-looking result, and the reason is gone.

An `except` clause is reported when its body has code (an empty one is [ERV001](no-empty-catch.md)'s
problem), it has no `raise` outside nested functions, and it does not use the error. Using the error means
reading the bound name (`except ValueError as error:` ... `error`), or logging with the traceback without
naming it: `logger.exception(...)` or a log call with `exc_info=`.

`with suppress(...)` and `with contextlib.suppress(...)` swallow errors by design and are reported too
(Python only: JavaScript and C# have no equivalent).

Examples of **incorrect** code:

```python
try:
    return repository.find(order_id)
except LookupError:
    return None

with contextlib.suppress(OSError):
    os.remove(path)
```

Examples of **correct** code:

```python
try:
    return repository.find(order_id)
except OrderNotFoundError:
    logger.info("order not found", exc_info=True)
    return None

try:
    os.remove(path)
except FileNotFoundError:
    already_removed = True
```

## Options

```toml
[tool.error-visibility.rules.no-swallowed-error]
allowed_types = ["FileNotFoundError"]
```

- `allowed_types` (default `[]`): exception types (last name, as written) that may be swallowed, in `except`
  clauses and in `suppress(...)`. Skipped only when every type caught is allowed.
