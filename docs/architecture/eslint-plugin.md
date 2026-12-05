# eslint-plugin-error-visibility: design

This is the reference design. The [Python plugin](python-plugin.md) and the [C# analyzers](csharp-analyzers.md)
implement the same rules and record only where they differ.

## Goal

When something fails in production, the team should be able to see what failed, where and why. Most of the
ways that information gets lost happen inside error handlers, and most of them are visible in the syntax:

| Code   | Rule                  | What is lost                                       | Recommended |
| ------ | --------------------- | -------------------------------------------------- | ----------- |
| ERV001 | `no-empty-catch`      | The error, completely                              | error       |
| ERV002 | `no-swallowed-error`  | The error, behind a normal-looking result          | error       |
| ERV003 | `no-broad-catch`      | The difference between the expected error and bugs | warn        |
| ERV004 | `require-error-cause` | The original error when it is wrapped              | error       |
| ERV005 | `log-error-object`    | The stack, type and cause in the log               | error       |
| ERV006 | `no-generic-error`    | What failed (every error is `Error`)               | warn        |
| ERV007 | `no-console-error`    | The error in the log pipeline (it went to stdout)  | warn        |

The `error` rules point at information that is lost today. The `warn` rules are about how easy failures are to
tell apart, and a codebase can have good reasons to break them in a few places.

## Decisions

### Syntax only

The rules read the syntax tree and scope analysis, never type information. That keeps them fast (they run in
the editor on every keystroke), lets them run on JavaScript, and lets the Python and C# versions match them
closely. The price: a log call is recognized by name (see Settings), and `throw new Error(...)` is recognized by
the class name, not by checking what the class extends.

### What counts as a handler

A handler is a `catch` clause or an inline callback passed to a promise's `.catch(...)`. Code in a nested function inside a handler does not run as part of it, so `throw`
and log calls there do not count. A nested `catch` is a handler of its own.

All rules share one walk per handler body: `descendants()` in `src/utils/handlers.ts` is cached in a `WeakMap`
keyed by the body node, so seven rules cost about one walk.

### Using the error

ERV002 treats any read of the caught binding as handling it, including passing it to a function the rule
cannot see into. A rule that tried to decide whether the error reaches a log would need whole-program
analysis; this one catches the common case (the binding is never read) with no false positives. Whether a log
call keeps the stack is ERV005's job.

### Log calls

A call `<object>.<method>(...)` is a log call when the last name of `<object>` is in `loggers` and `<method>` is
in `logMethods`. Names are compared after lower-casing and dropping leading `_` and `#`, so `this.#logger`,
`_log` and `Logger` all match `logger`. Both lists come from `settings.errorVisibility` and replace the default
when given.

### Overlap between rules

Each problem is reported once. ERV002 and ERV003 skip empty handlers (ERV001 reports them); ERV003 skips
handlers that swallow the error (ERV002 reports them).

### Parked

`no-log-and-rethrow` (logging an error and then throwing it, which logs it twice) is parked: whether it is a
problem depends on the codebase's logging convention. See the README's Next goals.

## Settings

```js
settings: { errorVisibility: { loggers: [...], logMethods: [...] } }
```

Rule options are objects with lists of strings only, so they map one to one onto `[tool.error-visibility]` in
Python and comma-separated `.globalconfig` values in C#. An invalid setting throws when the first rule runs,
with a message that names the setting.

## Performance

The budget is 5 ms of rule time per 1,000 lines on the generated benchmark (`npm run bench -- --budget 5`, run in
CI). The baseline is in [`packages/eslint-plugin/bench/BASELINE.md`](../../packages/eslint-plugin/bench/BASELINE.md).
