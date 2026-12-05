# ERV001 no-empty-catch

Disallow `catch` blocks with no code.

ESLint counterpart: [`error-visibility/no-empty-catch`](../../eslint-plugin/rules/no-empty-catch.md). Python
counterpart: [ERV001](../../python-plugin/rules/no-empty-catch.md). Default severity: **Warning**.

## Rule details

An empty `catch` block hides the failure: nothing is logged, and the code carries on as if it had worked. A
comment does not count as code.

Log the exception with context, rethrow it, or handle it in code. To ignore one type on purpose (for example a
cancellation you expect), list it in `allowed_types`.

Examples of **incorrect** code:

```csharp
try
{
    settings = JsonSerializer.Deserialize<Settings>(raw);
}
catch (JsonException)
{
    // ignore
}
```

Examples of **correct** code:

```csharp
try
{
    settings = JsonSerializer.Deserialize<Settings>(raw);
}
catch (JsonException ex)
{
    logger.LogWarning(ex, "Settings are not valid JSON, using defaults");
}
```

## Options

```ini
error_visibility.rules.no-empty-catch.allowed_types = OperationCanceledException, TaskCanceledException
```

- `allowed_types` (default empty): exception types (last name, as written) that may be caught with an empty
  block. A bare `catch` is never allowed.
