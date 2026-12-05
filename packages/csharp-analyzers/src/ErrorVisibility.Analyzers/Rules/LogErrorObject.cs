using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV005 log-error-object: log calls in a `catch` pass the exception as the exception argument.</summary>
internal sealed class LogErrorObject() : Rule(
    "ERV005",
    "log-error-object",
    "Log call keeps only the exception's text",
    "Require log calls in a catch block that mention the exception to pass it as the exception argument, before the message.",
    DiagnosticSeverity.Warning)
{
    public override void Check(FileContext context, RuleOptions options)
    {
        foreach (var handler in context.Handlers)
        {
            if (handler.Name is null)
            {
                continue;
            }

            foreach (var invocation in handler.Nodes(skipHandlers: true).OfType<InvocationExpressionSyntax>())
            {
                if (!Handler.IsLogCall(invocation, context.Settings) ||
                    !invocation.ArgumentList.DescendantNodes().Any(handler.IsError) ||
                    PassesException(invocation.ArgumentList, handler))
                {
                    continue;
                }

                context.Report(
                    this,
                    invocation,
                    $"This log call keeps only the text of `{handler.Name}`, so the stack trace and inner exceptions " +
                    $"are lost. Pass the exception first: `logger.LogError({handler.Name}, \"what failed\")`.");
            }
        }
    }

    /// <summary>
    /// The exception passed as the logger's exception argument: by name (`exception: ex`), or positionally before the
    /// message template, as Microsoft.Extensions.Logging, Serilog and NLog take it. After the template it is only a
    /// format argument.
    /// </summary>
    private static bool PassesException(ArgumentListSyntax arguments, Handler handler)
    {
        foreach (var argument in arguments.Arguments)
        {
            if (argument.NameColon is not null)
            {
                if (argument.NameColon.Name.Identifier.Text is "exception" or "ex" && handler.IsError(argument.Expression))
                {
                    return true;
                }

                continue;
            }

            if (argument.Expression is InterpolatedStringExpressionSyntax ||
                argument.Expression.IsKind(SyntaxKind.StringLiteralExpression) ||
                argument.Expression is BinaryExpressionSyntax)
            {
                return false;
            }

            if (handler.IsError(argument.Expression))
            {
                return true;
            }
        }

        return false;
    }
}
