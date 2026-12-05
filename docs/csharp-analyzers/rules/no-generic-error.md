# ERV006 no-generic-error

Disallow throwing `Exception`, `SystemException` or `ApplicationException`; throw a type that names the failure.

ESLint counterpart: [`error-visibility/no-generic-error`](../../eslint-plugin/rules/no-generic-error.md). Python
counterpart: [ERV006](../../python-plugin/rules/no-generic-error.md). Default severity: **Info**.

## Rule details

`throw new Exception("...")` can only be told apart by its message, and it forces callers into
`catch (Exception)` (see [ERV003](no-broad-catch.md)). An exception type names the failure once, so logs can be
grouped and callers can catch exactly what they handle. This is the same advice as CA2201, as an analyzer that
works without the .NET analyzers' `AnalysisMode`.

`throw new X(...)` in statements and `throw` expressions is reported when `X` (last name, as written) is a
generic type. Built-in specific types (`InvalidOperationException`, `ArgumentException`) are fine.

Examples of **incorrect** code:

```csharp
throw new Exception($"Order {id} not found");
```

Examples of **correct** code:

```csharp
public sealed class OrderNotFoundException(string id) : Exception($"Order {id} not found");

throw new OrderNotFoundException(id);
```

## Options

```ini
error_visibility.rules.no-generic-error.generic_errors = Exception, SystemException, ApplicationException
```

- `generic_errors`: exception types too generic to throw.
