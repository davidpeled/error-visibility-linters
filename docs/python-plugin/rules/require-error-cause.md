# ERV004 require-error-cause

Require exceptions raised in an `except` clause to chain the caught one with `from`.

ESLint counterpart: [`error-visibility/require-error-cause`](../../eslint-plugin/rules/require-error-cause.md).

## Rule details

Python sets `__context__` on an exception raised while handling another, but the traceback then says
"During handling of the above exception, another exception occurred", which reads as a second bug in the
handler. `raise NewError(...) from error` sets `__cause__` and says "The above exception was the direct cause
of the following exception", and error trackers group the chain correctly.

In an `except` clause (outside nested functions), every `raise X(...)` and `raise X` must have a `from`
clause. Re-raising (`raise`, `raise error`) is fine. `from None` is reported too: it hides the original error
on purpose, which is what this rule is about. An `except` clause without `as name` is reported with a hint to
bind it.

Examples of **incorrect** code:

```python
try:
    payments.charge(order)
except TimeoutError as error:
    raise PaymentFailedError(f"payment failed: {error}")

try:
    port = int(raw)
except ValueError:
    raise ConfigError("PORT is not a number") from None
```

Examples of **correct** code:

```python
try:
    payments.charge(order)
except TimeoutError as error:
    raise PaymentFailedError("payment failed") from error
```

## Options

None.
