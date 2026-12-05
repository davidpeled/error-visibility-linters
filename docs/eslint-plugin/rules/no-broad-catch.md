# error-visibility/no-broad-catch

Disallow `catch` blocks that handle every error the same way, without telling errors apart or rethrowing.

Recommended severity: **warn**.

## Rule details

A `catch` in JavaScript catches everything: the failure you expected, but also a `TypeError` from a bug, a
timeout or an out-of-memory error. When the handler treats them all the same (log and return a fallback),
unexpected failures are reported as the expected one, and the bug hides behind a familiar log line.

A `catch` clause is reported when it uses the error, has no `throw` and does not tell errors apart. These
count as telling errors apart:

- `error instanceof SomeError`
- comparing `error.name` or `error.code` (`===`, `!==`, `==`, `!=`, or `switch`)
- a type guard named `isXxx(error)` (`isAxiosError(error)`, `axios.isAxiosError(error)`)

Handlers the other rules already report (empty, or swallowing the error) are left to them. Promise `.catch`
callbacks are not checked.

Top-level handlers that must catch everything (an HTTP error middleware, a job runner) are the place for a
broad catch: tell expected errors apart there and log the rest at error level, or disable the rule for that
line with a comment that says why.

Examples of **incorrect** code:

```ts
try {
  return await payments.charge(order);
} catch (error) {
  logger.error("payment failed", error);
  return null;
}
```

Examples of **correct** code:

```ts
try {
  return await payments.charge(order);
} catch (error) {
  if (error instanceof CardDeclinedError) {
    logger.warn("card declined", error);
    return null;
  }
  throw error;
}
```

## Options

None.
