using System.Collections.Generic;
using Microsoft.CodeAnalysis;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV001 no-empty-catch: a `catch` block runs some code.</summary>
internal sealed class NoEmptyCatch() : Rule(
    "ERV001",
    "no-empty-catch",
    "Empty catch block",
    "Disallow catch blocks with no code: the error is caught and nothing logs it or handles it.",
    DiagnosticSeverity.Warning)
{
    public override IReadOnlyDictionary<string, string> Options { get; } = new Dictionary<string, string>
    {
        ["allowed_types"] = "",
    };

    public override void Check(FileContext context, RuleOptions options)
    {
        var allowed = options.List("allowed_types");
        foreach (var handler in context.Handlers)
        {
            if (!handler.IsEmpty || handler.CatchesOnly(allowed))
            {
                continue;
            }

            context.Report(
                this,
                handler.Node.CatchKeyword,
                "An empty catch block hides the error: nothing logs it and nothing sees it fail. Log it with " +
                "context, rethrow it, or handle it in code.");
        }
    }
}
