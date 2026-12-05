# ERV004 require-error-cause

Require exceptions thrown from a `catch` block to pass the caught exception as their inner exception, and
rethrow with `throw;` instead of `throw ex;`.

ESLint counterpart: [`error-visibility/require-error-cause`](../../eslint-plugin/rules/require-error-cause.md).
Python counterpart: [ERV004](../../python-plugin/rules/require-error-cause.md). Default severity: **Warning**.

## Rule details

Wrapping an exception in a more meaningful one is good practice, but only if the original survives as the
`InnerException`: otherwise the log shows where the exception was wrapped, not where it happened.

In a `catch` block (outside lambdas, local functions and nested `catch` blocks), every `throw new X(...)` and
`throw new(...)` must pass the caught exception as one of its arguments. A `catch` without a variable is reported
with a hint to name it. Factories (`throw Wrap(ex)`) are not checked.

`throw ex;` is reported too (C# only): it resets the stack trace to the `throw` line, the same problem as
CA2200. Rethrow with `throw;`.

Examples of **incorrect** code:

```csharp
catch (TimeoutException ex)
{
    throw new PaymentFailedException($"Payment failed: {ex.Message}");
}

catch (TimeoutException ex)
{
    logger.LogWarning(ex, "Retrying");
    throw ex;
}
```

Examples of **correct** code:

```csharp
catch (TimeoutException ex)
{
    throw new PaymentFailedException("Payment failed", ex);
}

catch (TimeoutException ex)
{
    logger.LogWarning(ex, "Retrying");
    throw;
}
```

## Options

None.
