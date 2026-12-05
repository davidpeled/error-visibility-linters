// expect: ERV005
using System;
using System.Threading.Tasks;

namespace Ordering;

// The log line says "payment failed: timed out" but has no stack trace to find where.
public static class LogErrorObject
{
    private static readonly Logger logger = new();

    public static async Task<string> PayAsync(string orderId)
    {
        try
        {
            return await Payments.ChargeCardAsync(orderId).ConfigureAwait(false);
        }
        catch (TimeoutException ex)
        {
            logger.LogError("Payment failed: {Reason}", ex.Message);
            throw;
        }
    }
}
