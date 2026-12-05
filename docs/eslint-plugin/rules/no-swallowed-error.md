# error-visibility/no-swallowed-error

Disallow error handlers that neither use the caught error nor throw, including promise `.catch` callbacks.

Recommended severity: **error**.

## Rule details

A handler that never reads the error and never throws swallows it: `return null`, `return false` or a
log line without the error turns a failure into a normal-looking result, and the reason is gone. Callers
cannot tell "not found" from "the database is down", and nobody can find out afterwards.

A `catch` clause or an inline promise `.catch(callback)` is reported when:

- its body has code (an empty `catch` clause is [`no-empty-catch`](no-empty-catch.md)'s problem), and
- it does not read the caught error anywhere (no binding, or a binding that is never used), and
- it has no `throw` outside nested functions.

Passing the error anywhere counts as using it: to a logger, to a `Result`, to a callback. Whether a log call
keeps the stack is [`log-error-object`](log-error-object.md)'s job.

Examples of **incorrect** code:

```ts
try {
  return await repository.find(id);
} catch (error) {
  return null;
}

try {
  await mailer.send(message);
} catch {
  logger.warn("could not send the mail");
}

prefetch(id).catch(() => {});
```

Examples of **correct** code:

```ts
try {
  return await repository.find(id);
} catch (error) {
  if (error instanceof NotFoundError) return null;
  throw error;
}

prefetch(id).catch((error) => logger.warn("prefetch failed", error));
```

## Options

None.
