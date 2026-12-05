using System.Collections.Concurrent;
using Ordering.Errors;

namespace Ordering.Domain;

public sealed class Order(string id, long amountCents)
{
    public string Id { get; } = id;

    public long AmountCents { get; } = amountCents;

    public string Status { get; set; } = "pending";

    public string? ChargeId { get; set; }
}

/// <summary>In-memory orders. A missing order is an <see cref="OrderNotFoundException" />, never null.</summary>
public sealed class OrderRepository
{
    private readonly ConcurrentDictionary<string, Order> _orders = new();

    public void Save(Order order) => _orders[order.Id] = order;

    public Order Get(string id) => _orders.TryGetValue(id, out var order) ? order : throw new OrderNotFoundException(id);
}
