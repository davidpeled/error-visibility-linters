# ERV002 no-swallowed-error

Disallow `catch` blocks that neither use the caught exception nor throw.

ESLint counterpart: [`error-visibility/no-swallowed-error`](../../eslint-plugin/rules/no-swallowed-error.md).
Python counterpart: [ERV002](../../python-plugin/rules/no-swallowed-error.md). Default severity: **Warning**.

## Rule details

A `catch` that never reads the exception and never throws swallows it: `return null`, `return false` or a log
line without the exception turns a failure into a normal-looking result, and the reason is gone.

A `catch` block is reported when it has code (an empty one is [ERV001](no-empty-catch.md)'s problem), has no
`throw` statement or `throw` expression outside lambdas and local functions, and never reads the caught
exception's variable (or has none: `catch (IOException)`, `catch`). A read in the `when` filter counts, so the
`catch (Exception ex) when (Log(ex))` idiom is fine.

Examples of **incorrect** code:

```csharp
try
{
    return await repository.FindAsync(id);
}
catch (DbException)
{
    return null;
}
```

Examples of **correct** code:

```csharp
try
{
    return await repository.FindAsync(id);
}
catch (DbException ex)
{
    logger.LogWarning(ex, "Lookup of {Id} failed", id);
    return null;
}
```

## Options

```ini
error_visibility.rules.no-swallowed-error.allowed_types = OperationCanceledException
```

- `allowed_types` (default empty): exception types (last name, as written) that may be swallowed.
