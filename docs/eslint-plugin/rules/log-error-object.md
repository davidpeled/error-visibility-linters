# error-visibility/log-error-object

Require log calls in an error handler to pass the error object, not only its message or its text.

Recommended severity: **error**.

## Rule details

`logger.error(error.message)` and ``logger.error(`failed: ${error}`)`` write one line of text. The stack,
the error type, its `code` and its `cause` are gone, and structured loggers (pino, winston, bunyan) cannot
serialize what they never received.

Inside a `catch` clause or a promise `.catch` callback, a log call that mentions the caught error must also
pass it as a value: as an argument (`logger.error("failed", error)`), as a property of an object argument
(`logger.error({ err: error }, "failed")`) or in an array. A log call that mentions the error only through
`error.message`, `error.stack`, `String(error)`, a template literal or concatenation is reported.

A log call is `<object>.<method>(...)` where the last name of `<object>` is a logger
(`logger`, `log`, `this.logger`, `this.#log`, `ctx.log`; compared without case and leading `_`) and the method
is a log method. Both lists are set in [`settings.errorVisibility`](../../../packages/eslint-plugin/README.md#settings).

Examples of **incorrect** code:

```ts
try {
  await payments.charge(order);
} catch (error) {
  logger.error(`payment failed: ${error.message}`);
  throw error;
}
```

Examples of **correct** code:

```ts
try {
  await payments.charge(order);
} catch (error) {
  logger.error("payment failed", error);
  throw error;
}

// pino
logger.error({ err: error, orderId }, "payment failed");
```

## Options

None. Loggers and log methods come from `settings.errorVisibility`.
