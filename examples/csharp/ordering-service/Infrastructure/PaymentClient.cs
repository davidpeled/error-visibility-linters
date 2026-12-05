using System;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Ordering.Errors;

namespace Ordering.Infrastructure;

/// <summary>Charges orders through the payment provider's HTTP API.</summary>
public sealed class PaymentClient(HttpClient http)
{
    private sealed record ChargeResponse(string ChargeId);

    public async Task<string> ChargeAsync(string orderId, long amountCents, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await http.PostAsJsonAsync(new Uri("/charges", UriKind.Relative), new { orderId, amountCents }, cancellationToken).ConfigureAwait(false);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadFromJsonAsync<ChargeResponse>(cancellationToken).ConfigureAwait(false);
            return body?.ChargeId ?? throw new InvalidOperationException("The payment provider answered without a charge id.");
        }
        catch (HttpRequestException ex)
        {
            throw new PaymentFailedException(orderId, ex);
        }
    }
}
