# ERV007 no-console-error

Disallow reporting caught exceptions with `Console`, `Debug` or `Trace` instead of the logger.

ESLint counterpart: [`error-visibility/no-console-error`](../../eslint-plugin/rules/no-console-error.md). Python
counterpart: [ERV007](../../python-plugin/rules/no-console-error.md). Default severity: **Info**.

## Rule details

`Console.WriteLine(ex)` or `Debug.WriteLine(ex)` in a `catch` writes the exception with no level, no category
and no scope (request id, trace id). Log providers and the log pipeline never see it, and `Debug` calls are
removed from Release builds altogether. Use `ILogger`, which also lets [ERV005](log-error-object.md) check that
the exception is kept.

In a `catch` block, every call on `Console`, `Console.Error`, `Console.Out`, `Debug` or `Trace` (also written
with `System.` or `System.Diagnostics.`) is reported. Calls outside `catch` blocks are not checked.

Examples of **incorrect** code:

```csharp
catch (TimeoutException ex)
{
    Console.Error.WriteLine($"Payment failed: {ex}");
    throw;
}
```

Examples of **correct** code:

```csharp
catch (TimeoutException ex)
{
    logger.LogError(ex, "Payment failed");
    throw;
}
```

## Options

```ini
error_visibility.rules.no-console-error.types = Console, Debug, Trace
```

- `types`: types whose methods write to the console, matched by the first name after `System.` /
  `System.Diagnostics.`.
