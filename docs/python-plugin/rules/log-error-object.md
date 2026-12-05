# ERV005 log-error-object

Require log calls in an `except` clause that mention the error to keep its traceback.

ESLint counterpart: [`error-visibility/log-error-object`](../../eslint-plugin/rules/log-error-object.md).

## Rule details

`logger.error("failed: %s", error)` and `logger.error(f"failed: {error}")` write the error's text only: the
type, the traceback and the cause chain are lost. The `logging` module records the traceback only with
`logger.exception(...)` or `exc_info=`.

In an `except ... as name:` clause, a log call that mentions `name` anywhere in its arguments is reported
unless it is `logger.exception(...)` or passes `exc_info` (`exc_info=True` or `exc_info=error`). This differs
from the ESLint rule, where passing the error object is enough: a Python logger formats an argument into the
message, while JavaScript loggers serialize it.

A log call is `<object>.<method>(...)` where the last name of `<object>` is a logger (`logger`, `log`,
`logging`, `self._logger`; compared without case and leading `_`) and the method a log method. Both lists are
set in `[tool.error-visibility]` (`loggers`, `log_methods`), so structlog and loguru names can be added.

Examples of **incorrect** code:

```python
try:
    payments.charge(order)
except TimeoutError as error:
    logger.error("payment failed: %s", error)
    raise
```

Examples of **correct** code:

```python
try:
    payments.charge(order)
except TimeoutError:
    logger.exception("payment failed")
    raise

except TimeoutError as error:
    logger.warning("payment failed: %s", error, exc_info=True)
```

## Options

None. Loggers and log methods come from `[tool.error-visibility]`.
