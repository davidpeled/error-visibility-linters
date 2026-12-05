# ERV003 no-broad-catch

Disallow catching `Exception` without a `when` filter, a type check or a rethrow.

ESLint counterpart: [`error-visibility/no-broad-catch`](../../eslint-plugin/rules/no-broad-catch.md). Python
counterpart: [ERV003](../../python-plugin/rules/no-broad-catch.md). Default severity: **Info** (raise it with
`dotnet_diagnostic.ERV003.severity = warning`).

## Rule details

`catch (Exception ex)` catches the failure you expected, but also a `NullReferenceException` from a bug, an
`OutOfMemoryException` or a timeout. When the block handles them all the same way, unexpected failures are
reported as the expected one.

A `catch` of a broad type (`broad_types`) or a bare `catch` is reported when it has no `when` filter, uses the
exception (see [ERV002](no-swallowed-error.md)), has no `throw`, and does not check the exception's type
(`ex is SomeException`, `ex is SomeException other`, `switch (ex)` or `ex switch`). Empty and swallowing blocks
are left to ERV001 and ERV002.

A last-resort handler (an ASP.NET Core exception middleware, a hosted service loop) is the place for a broad
catch: tell expected exceptions apart with `is`, or suppress the rule there with `#pragma warning disable ERV003`
and the reason.

Examples of **incorrect** code:

```csharp
try
{
    return await payments.ChargeAsync(order);
}
catch (Exception ex)
{
    logger.LogError(ex, "Payment failed");
    return null;
}
```

Examples of **correct** code:

```csharp
try
{
    return await payments.ChargeAsync(order);
}
catch (CardDeclinedException ex)
{
    logger.LogWarning(ex, "Card declined");
    return null;
}
```

## Options

```ini
error_visibility.rules.no-broad-catch.broad_types = Exception, SystemException, IOException
```

- `broad_types` (default `Exception, SystemException`): exception types too broad to handle without telling
  them apart.
