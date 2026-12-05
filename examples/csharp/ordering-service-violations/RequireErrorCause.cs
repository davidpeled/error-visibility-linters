// expect: ERV004
using System;
using System.Threading.Tasks;

namespace Ordering;

// The provider's exception (timeout? declined card?) is replaced by a message with no stack trace.
public static class RequireErrorCause
{
    public static async Task<string> PayAsync(string orderId)
    {
        try
        {
            return await Payments.ChargeCardAsync(orderId).ConfigureAwait(false);
        }
        catch (TimeoutException ex)
        {
            throw new PaymentFailedException($"Payment failed for {orderId}: {ex.Message}");
        }
    }
}
