using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using Ordering.Errors;
using Ordering.Infrastructure;

namespace Ordering.Domain;

public sealed partial class OrderService(OrderRepository orders, PaymentClient payments, ILogger<OrderService> logger)
{
    public Order Place(string id, long amountCents)
    {
        if (amountCents <= 0)
        {
            throw new ValidationException($"amountCents must be positive, got {amountCents}");
        }

        var order = new Order(id, amountCents);
        orders.Save(order);
        return order;
    }

    /// <summary>A failed payment is logged here with the order id, then rethrown for the caller.</summary>
    public async Task<Order> PayAsync(string id, CancellationToken cancellationToken)
    {
        var order = orders.Get(id);
        try
        {
            order.ChargeId = await payments.ChargeAsync(order.Id, order.AmountCents, cancellationToken).ConfigureAwait(false);
        }
        catch (PaymentFailedException ex)
        {
            PaymentFailed(logger, ex, id);
            throw;
        }

        order.Status = "paid";
        return order;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Payment failed for order {OrderId}")]
    private static partial void PaymentFailed(ILogger logger, System.Exception exception, string orderId);
}
