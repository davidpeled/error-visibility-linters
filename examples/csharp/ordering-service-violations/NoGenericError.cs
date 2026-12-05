// expect: ERV006
using System;

namespace Ordering;

// Callers, logs and alerts can only tell this exception apart by parsing its message.
public static class NoGenericError
{
    public static void AssertQuantity(int quantity)
    {
        if (quantity <= 0)
        {
            throw new Exception($"quantity must be positive, got {quantity}");
        }
    }
}
