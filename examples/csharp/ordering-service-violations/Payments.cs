using System;
using System.Threading.Tasks;

namespace Ordering;

/// <summary>The clean code the violation files call.</summary>
public static class Payments
{
    public static Task<string> ChargeCardAsync(string orderId) => Task.FromResult(orderId);
}

public sealed class Logger
{
    public void LogError(string message, params object?[] args) => Console.Out.Flush();

    public void LogError(Exception exception, string message, params object?[] args) => Console.Out.Flush();
}

public sealed class PaymentFailedException(string message, Exception? inner = null) : Exception(message, inner);
