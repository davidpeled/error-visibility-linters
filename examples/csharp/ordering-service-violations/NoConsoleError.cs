// expect: ERV007
using System;
using System.Threading.Tasks;

namespace Ordering;

// The exception goes to stderr: no level, no request id, and the log pipeline does not collect it.
public static class NoConsoleError
{
    public static async Task<string> PayAsync(string orderId)
    {
        try
        {
            return await Payments.ChargeCardAsync(orderId).ConfigureAwait(false);
        }
        catch (TimeoutException ex)
        {
            await Console.Error.WriteLineAsync($"Payment failed: {ex}").ConfigureAwait(false);
            throw;
        }
    }
}
