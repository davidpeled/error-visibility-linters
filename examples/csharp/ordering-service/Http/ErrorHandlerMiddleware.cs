using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Ordering.Errors;

namespace Ordering.Http;

/// <summary>
/// The only place that turns exceptions into responses. Expected ones (<see cref="AppException" />) become their
/// status; anything else is a bug: it is logged with its stack trace and answered with 500.
/// </summary>
public sealed class ErrorHandlerMiddleware(RequestDelegate next, ILogger<ErrorHandlerMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            if (ex is AppException expected)
            {
                context.Response.StatusCode = expected.Status;
                await context.Response.WriteAsJsonAsync(new { code = expected.Code, message = expected.Message }).ConfigureAwait(false);
                return;
            }

            logger.LogError(ex, "Request {Method} {Path} failed", context.Request.Method, context.Request.Path);
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            await context.Response.WriteAsJsonAsync(new { code = "INTERNAL" }).ConfigureAwait(false);
        }
    }
}
