# ERV005 log-error-object

Require log calls in a `catch` block that mention the exception to pass it as the exception argument, before
the message.

ESLint counterpart: [`error-visibility/log-error-object`](../../eslint-plugin/rules/log-error-object.md). Python
counterpart: [ERV005](../../python-plugin/rules/log-error-object.md). Default severity: **Warning**.

## Rule details

`logger.LogError(ex.Message)`, `logger.LogError($"Failed: {ex}")` and `logger.LogError("Failed: {Reason}", ex)`
all log text: the exception becomes part of the message (or a format argument), so structured sinks
(Application Insights, Seq, OpenTelemetry) do not record it as an exception, with its type, stack trace and inner
exceptions.

Microsoft.Extensions.Logging, Serilog and NLog all take the exception as a separate argument before the message
template. In a `catch (... ex)` block, a log call that mentions `ex` anywhere in its arguments must pass `ex`
itself either positionally before the first string argument (`LogError(ex, "...")`,
`Log(LogLevel.Error, eventId, ex, "...")`) or by name (`exception: ex`).

A log call is `<receiver>.<Method>(...)` where the receiver's last name is a logger (`logger`, `_logger`,
`Log`, `this.logger`; compared without case and leading `_`) and the method is a log method (`LogError`,
`LogWarning`, ..., `Error`, `Warning`, `Fatal`, ...). Both lists are settings. `[LoggerMessage]` methods are not
checked: their signature already takes the exception as a parameter.

Examples of **incorrect** code:

```csharp
catch (TimeoutException ex)
{
    logger.LogError("Payment failed: {Reason}", ex.Message);
    throw;
}
```

Examples of **correct** code:

```csharp
catch (TimeoutException ex)
{
    logger.LogError(ex, "Payment failed for {OrderId}", orderId);
    throw;
}
```

## Options

None. Loggers and log methods come from `error_visibility.loggers` and `error_visibility.log_methods`.
