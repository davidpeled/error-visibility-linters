# ERV007 no-console-error

Disallow reporting caught errors with `print` or `traceback.print_exc` instead of the logger.

ESLint counterpart: [`error-visibility/no-console-error`](../../eslint-plugin/rules/no-console-error.md).

## Rule details

`print(error)` and `traceback.print_exc()` in a handler write to stdout or stderr with no level, no logger
name and no structure. Log handlers, formatters and the log pipeline never see them. Use the logger
(`logger.exception(...)`), which also keeps the traceback.

Inside an `except` clause, calls to `print`, `pprint`, `pprint.pprint`, `traceback.print_exc`,
`traceback.print_exception`, `traceback.print_tb`, `sys.stderr.write` and `sys.stdout.write` are reported,
matched by the dotted name as written. Calls outside handlers are not checked.

Examples of **incorrect** code:

```python
try:
    payments.charge(order)
except TimeoutError:
    traceback.print_exc()
    raise
```

Examples of **correct** code:

```python
try:
    payments.charge(order)
except TimeoutError:
    logger.exception("payment failed")
    raise
```

## Options

```toml
[tool.error-visibility.rules.no-console-error]
calls = ["print", "traceback.print_exc", "click.echo"]
```

- `calls`: dotted names of calls that write to the console. Replaces the default list.
