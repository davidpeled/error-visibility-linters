# error-visibility/require-error-cause

Require errors thrown from an error handler to keep the caught error as their `cause`.

Recommended severity: **error**.

## Rule details

Wrapping an error in a more meaningful one is good practice, but only if the original survives. A new error
built from a message (or from `error.message`) loses the original's type, stack and its own cause chain, so the
log shows where the error was wrapped, not where it happened. Since ES2022 every `Error` takes
`{ cause }`, and loggers such as pino and winston print the chain.

Inside a `catch` clause or a promise `.catch` callback, every `throw new X(...)` must either pass
`{ cause: error }` (any object argument with a `cause` property) or pass the error itself as an argument
(`new DatabaseError(error)`, for error classes that take it). A `catch` without a binding cannot pass a
cause and is reported with a hint to add one. `throw error`, factories (`throw wrap(error)`) and throws in
nested functions are not checked. A destructured binding (`catch ({ message })`) is skipped: there is no error
object left to pass.

Examples of **incorrect** code:

```ts
try {
  await payments.charge(order);
} catch (error) {
  throw new PaymentFailedError(`payment failed: ${error.message}`);
}

try {
  config = JSON.parse(raw);
} catch {
  throw new ConfigError("invalid config");
}
```

Examples of **correct** code:

```ts
try {
  await payments.charge(order);
} catch (error) {
  throw new PaymentFailedError("payment failed", { cause: error });
}
```

## Options

None.
