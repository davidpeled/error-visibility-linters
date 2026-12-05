using System;
using System.Collections.Generic;
using System.Globalization;
using Ordering.Errors;

namespace Ordering.Infrastructure;

/// <summary>Config from the environment. A broken value fails startup, with the parse error as inner exception.</summary>
public sealed record AppConfig(int Port, Uri PaymentUrl)
{
    public static AppConfig Load(IReadOnlyDictionary<string, string?> env)
    {
        var portText = env.GetValueOrDefault("PORT") ?? "3000";
        if (!int.TryParse(portText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var port))
        {
            throw new ConfigException($"PORT must be an integer, got \"{portText}\"");
        }

        try
        {
            return new AppConfig(port, new Uri(env.GetValueOrDefault("PAYMENT_URL") ?? "http://localhost:4000"));
        }
        catch (UriFormatException ex)
        {
            throw new ConfigException("PAYMENT_URL is not a valid URL", ex);
        }
    }
}
