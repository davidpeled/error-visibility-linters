using System.Collections.Generic;
using Microsoft.CodeAnalysis;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV002 no-swallowed-error: a `catch` block uses the exception or throws.</summary>
internal sealed class NoSwallowedError() : Rule(
    "ERV002",
    "no-swallowed-error",
    "Swallowed exception",
    "Disallow catch blocks that neither use the caught exception nor throw.",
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
            // An empty block is ERV001's problem.
            if (handler.IsEmpty || handler.CatchesOnly(allowed) || handler.Throws || handler.ReadsError)
            {
                continue;
            }

            context.Report(
                this,
                handler.Node.CatchKeyword,
                "This catch swallows the exception: it never reads it and never throws. Log it, rethrow it, or " +
                "pass it on, so the failure stays visible.");
        }
    }
}
