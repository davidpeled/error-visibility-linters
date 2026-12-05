using System;

namespace Ordering.Errors;

/// <summary>
/// Base class of every exception the service throws on purpose. The code is stable, so logs, alerts and HTTP
/// responses can name the failure without parsing the message.
/// </summary>
public abstract class AppException(string code, int status, string message, Exception? inner = null)
    : Exception(message, inner)
{
    public string Code { get; } = code;

    public int Status { get; } = status;
}

public sealed class ValidationException(string message, Exception? inner = null)
    : AppException("VALIDATION_FAILED", 400, message, inner);

public sealed class OrderNotFoundException(string orderId)
    : AppException("ORDER_NOT_FOUND", 404, $"Order {orderId} does not exist");

public sealed class PaymentFailedException(string orderId, Exception inner)
    : AppException("PAYMENT_FAILED", 502, $"Payment for order {orderId} failed", inner);

public sealed class ConfigException(string message, Exception? inner = null)
    : AppException("CONFIG_INVALID", 500, message, inner);
