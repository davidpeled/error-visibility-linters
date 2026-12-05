# ERV006 no-generic-error

Disallow raising `Exception` or `BaseException`; raise a type that names the failure.

ESLint counterpart: [`error-visibility/no-generic-error`](../../eslint-plugin/rules/no-generic-error.md).

## Rule details

`raise Exception("...")` can only be told apart by its message, and it forces callers into
`except Exception:` (see [ERV003](no-broad-catch.md)). An exception class names the failure once, so logs can
be grouped and callers can catch exactly what they handle.

`raise Exception(...)`, `raise Exception` and the same for `BaseException` (also as `builtins.Exception`)
are reported anywhere in the file.

Examples of **incorrect** code:

```python
raise Exception(f"order {order_id} not found")
```

Examples of **correct** code:

```python
class OrderNotFoundError(LookupError):
    pass


raise OrderNotFoundError(f"order {order_id} not found")
```

## Options

```toml
[tool.error-visibility.rules.no-generic-error]
generic_errors = ["Exception", "BaseException", "RuntimeError"]
```

- `generic_errors` (default `["Exception", "BaseException"]`): exception types too generic to raise.
