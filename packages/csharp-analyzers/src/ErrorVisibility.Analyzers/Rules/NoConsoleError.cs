using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV007 no-console-error: a `catch` reports exceptions through the logger, not the console.</summary>
internal sealed class NoConsoleError() : Rule(
    "ERV007",
    "no-console-error",
    "Exception written to the console",
    "Disallow reporting caught exceptions with Console, Debug or Trace instead of the logger.",
    DiagnosticSeverity.Info)
{
    private static readonly string[] Namespaces = ["global::", "System.Diagnostics.", "System."];

    public override IReadOnlyDictionary<string, string> Options { get; } = new Dictionary<string, string>
    {
        ["types"] = "Console, Debug, Trace",
    };

    public override void Check(FileContext context, RuleOptions options)
    {
        var types = options.List("types");
        foreach (var handler in context.Handlers)
        {
            foreach (var invocation in handler.Nodes(skipHandlers: true).OfType<InvocationExpressionSyntax>())
            {
                if (invocation.Expression is not MemberAccessExpressionSyntax access)
                {
                    continue;
                }

                var receiver = Unqualified(access.Expression.ToString());
                var type = receiver.Split('.')[0];
                if (!types.Contains(type))
                {
                    continue;
                }

                context.Report(
                    this,
                    invocation,
                    $"`{receiver}.{access.Name.Identifier.Text}` writes the exception where log collection, levels and " +
                    "context do not reach it. Use the logger instead.");
            }
        }
    }

    private static string Unqualified(string name)
    {
        foreach (var prefix in Namespaces)
        {
            if (name.StartsWith(prefix, StringComparison.Ordinal))
            {
                name = name.Substring(prefix.Length);
            }
        }

        return name;
    }
}
