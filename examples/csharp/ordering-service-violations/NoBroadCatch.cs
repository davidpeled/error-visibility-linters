// expect: ERV003
using System;
using System.Threading.Tasks;

namespace Ordering;

// A bug in ChargeCardAsync (a NullReferenceException) is logged as a payment failure and the order stays unpaid.
public static class NoBroadCatch
{
    private static readonly Logger logger = new();

    public static async Task<string?> PayAsync(string orderId)
    {
        try
        {
            return await Payments.ChargeCardAsync(orderId).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Payment failed for {OrderId}", orderId);
            return null;
        }
    }
}
