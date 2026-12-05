// expect: ERV002
using System.Collections.Generic;
using System.Threading.Tasks;

namespace Ordering;

// A failed lookup and a missing order look the same to the caller, and nothing is logged.
public static class NoSwallowedError
{
    public static async Task<string?> FindOrderAsync(string orderId)
    {
        try
        {
            return await Payments.ChargeCardAsync(orderId).ConfigureAwait(false);
        }
        catch (KeyNotFoundException)
        {
            return null;
        }
    }
}
