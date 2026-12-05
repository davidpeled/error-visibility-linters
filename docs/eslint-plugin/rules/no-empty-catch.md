# error-visibility/no-empty-catch

Disallow `catch` blocks with no code.

Recommended severity: **error**.

## Rule details

An empty `catch` is the most direct way to make a failure invisible: the operation fails, nothing is logged,
no metric moves, and the code carries on as if it had worked. A comment (`// ignore`) does not count as code:
it explains the choice to the reader but still hides the failure from whoever runs the service.

Log the error with context, rethrow it, or handle it in code. Promise `.catch(() => {})` callbacks are
reported by [`no-swallowed-error`](no-swallowed-error.md).

Examples of **incorrect** code:

```ts
try {
  settings = JSON.parse(raw);
} catch {}

try {
  await cache.delete(key);
} catch (error) {
  // ignore
}
```

Examples of **correct** code:

```ts
try {
  settings = JSON.parse(raw);
} catch (error) {
  logger.warn("settings are not valid JSON, using defaults", error);
}
```

## Options

None.
