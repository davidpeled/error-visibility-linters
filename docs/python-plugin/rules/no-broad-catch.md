# ERV003 no-broad-catch

Disallow catching `Exception` or everything without telling errors apart or re-raising.

ESLint counterpart: [`error-visibility/no-broad-catch`](../../eslint-plugin/rules/no-broad-catch.md).

## Rule details

`except Exception:` (or a bare `except:`) catches the failure you expected, but also a `TypeError` from a
bug, a `KeyError` from bad data or a timeout. When the handler treats them all the same, unexpected failures
are reported as the expected one.

An `except` clause is reported when it catches a broad type (`broad_types`, alone or in a tuple) or
everything, uses the error (see [ERV002](no-swallowed-error.md)), has no `raise` and does not call
`isinstance(error, ...)`. Empty and swallowing clauses are left to ERV001 and ERV002.

A last-resort handler (an HTTP request handler, a worker loop) is the place for a broad catch: log the error
with `logger.exception` and mark the line with `# noqa: ERV003` and the reason.

Examples of **incorrect** code:

```python
try:
    return payments.charge(order)
except Exception:
    logger.exception("payment failed")
    return None
```

Examples of **correct** code:

```python
try:
    return payments.charge(order)
except CardDeclinedError:
    logger.warning("card declined", exc_info=True)
    return None
```

## Options

```toml
[tool.error-visibility.rules.no-broad-catch]
broad_types = ["Exception", "BaseException", "OSError"]
```

- `broad_types` (default `["Exception", "BaseException"]`): exception types too broad to handle without
  telling errors apart.
