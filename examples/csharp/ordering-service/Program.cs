using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Ordering.Domain;
using Ordering.Http;
using Ordering.Infrastructure;

var env = Environment.GetEnvironmentVariables().Cast<System.Collections.DictionaryEntry>()
    .ToDictionary(entry => (string)entry.Key, entry => (string?)entry.Value, StringComparer.Ordinal);
var config = AppConfig.Load(env);

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders().AddJsonConsole();
builder.Services.AddSingleton<OrderRepository>();
builder.Services.AddSingleton<OrderService>();
builder.Services.AddHttpClient<PaymentClient>(client => client.BaseAddress = config.PaymentUrl);

var app = builder.Build();
app.UseMiddleware<ErrorHandlerMiddleware>();
OrderEndpoints.Map(app);
app.Urls.Add($"http://localhost:{config.Port}");
await app.RunAsync().ConfigureAwait(false);
