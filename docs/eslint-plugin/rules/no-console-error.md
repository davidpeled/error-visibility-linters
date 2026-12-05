# error-visibility/no-console-error

Disallow reporting caught errors through `console` instead of the logger.

Recommended severity: **warn**.

## Rule details

`console.error(error)` in a handler writes to stderr with no level, no request or trace id and no structure.
In most deployments the log pipeline parses the application logger's output (JSON lines with fields), so a
console line is either dropped or lands as one unsearchable string. Use the logger, which also lets
[`log-error-object`](log-error-object.md) check that the stack is kept.

Inside a `catch` clause or a promise `.catch` callback, any call to a method of `console`, `process.stderr` or
`process.stdout` is reported. Console calls outside handlers are not checked (use ESLint's `no-console` for
that).

Examples of **incorrect** code:

```ts
try {
  await payments.charge(order);
} catch (error) {
  console.error("payment failed", error);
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
```

## Options

```js
"error-visibility/no-console-error": ["warn", { objects: ["console", "process.stderr", "out"] }]
```

- `objects` (default `["console", "process.stderr", "process.stdout"]`): objects whose methods write to the
  console, written as dotted names.
