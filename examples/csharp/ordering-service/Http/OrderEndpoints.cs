using System.Text.Json;
using System.Threading;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Ordering.Domain;
using Ordering.Errors;

namespace Ordering.Http;

public static class OrderEndpoints
{
    public sealed record PlaceOrderRequest(long? AmountCents);

    public static void Map(WebApplication app)
    {
        app.MapPost("/orders/{id}", async (string id, HttpRequest request, OrderService orders) =>
        {
            PlaceOrderRequest? body;
            try
            {
                body = await request.ReadFromJsonAsync<PlaceOrderRequest>().ConfigureAwait(false);
            }
            catch (JsonException ex)
            {
                throw new ValidationException("The request body is not valid JSON", ex);
            }

            var amount = body?.AmountCents ?? throw new ValidationException("amountCents is required");
            return Results.Created($"/orders/{id}", orders.Place(id, amount));
        });
        app.MapPost("/orders/{id}/pay", async (string id, OrderService orders, CancellationToken cancellationToken) =>
            Results.Ok(await orders.PayAsync(id, cancellationToken).ConfigureAwait(false)));
    }
}
