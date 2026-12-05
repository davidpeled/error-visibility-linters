using System.Collections.Generic;
using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV003 no-broad-catch: catching `Exception` tells exceptions apart or rethrows.</summary>
internal sealed class NoBroadCatch() : Rule(
    "ERV003",
    "no-broad-catch",
    "Broad catch handles every exception the same way",
    "Disallow catching Exception without a when filter, a type check or a rethrow.",
    DiagnosticSeverity.Info)
{
    public override IReadOnlyDictionary<string, string> Options { get; } = new Dictionary<string, string>
    {
        ["broad_types"] = "Exception, SystemException",
    };

    public override void Check(FileContext context, RuleOptions options)
    {
        var broad = options.List("broad_types");
        foreach (var handler in context.Handlers)
        {
            if (!handler.CatchesBroadly(broad) || handler.IsEmpty || handler.Throws || !handler.ReadsError || Narrows(handler))
            {
                continue;
            }

            context.Report(
                this,
                handler.Node.CatchKeyword,
                $"This catch handles every {handler.TypeName} the same way, so unexpected failures (bugs, timeouts) " +
                "look like the expected one. Catch the specific exception types, add a when filter, or rethrow " +
                "what you did not expect.");
        }
    }

    /// <summary>`ex is SomeException`, `ex is SomeException other` or `switch (ex)` / `ex switch`.</summary>
    private static bool Narrows(Handler handler) => handler.Nodes().Any(node => node switch
    {
        IsPatternExpressionSyntax pattern => handler.IsError(pattern.Expression),
        BinaryExpressionSyntax binary => binary.IsKind(SyntaxKind.IsExpression) && handler.IsError(binary.Left),
        SwitchStatementSyntax statement => handler.IsError(statement.Expression),
        SwitchExpressionSyntax expression => handler.IsError(expression.GoverningExpression),
        _ => false,
    });
}
