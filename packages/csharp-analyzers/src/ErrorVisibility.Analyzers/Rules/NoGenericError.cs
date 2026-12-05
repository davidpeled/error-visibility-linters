using System.Collections.Generic;
using System.Linq;
using Microsoft.CodeAnalysis;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV006 no-generic-error: throw a specific exception type, not `Exception`.</summary>
internal sealed class NoGenericError() : Rule(
    "ERV006",
    "no-generic-error",
    "Generic exception thrown",
    "Disallow throwing Exception, SystemException or ApplicationException; throw a type that names the failure.",
    DiagnosticSeverity.Info)
{
    public override IReadOnlyDictionary<string, string> Options { get; } = new Dictionary<string, string>
    {
        ["generic_errors"] = "Exception, SystemException, ApplicationException",
    };

    public override void Check(FileContext context, RuleOptions options)
    {
        var generic = options.List("generic_errors");
        foreach (var node in context.Root.DescendantNodes())
        {
            if (!Handler.IsThrow(node, out var thrown) ||
                Handler.CreationArguments(thrown, out var type) is null ||
                !generic.Contains(type))
            {
                continue;
            }

            context.Report(
                this,
                thrown!,
                $"A plain `{type}` cannot be told apart in logs, alerts or catch blocks. Throw a specific exception " +
                "type (e.g. `class OrderNotFoundException : Exception`) or a built-in one that names the failure.");
        }
    }
}
