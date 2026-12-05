using System.Collections.Generic;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>The rule registry. Codes never change meaning and are never reused.</summary>
internal static class RuleRegistry
{
    public static IReadOnlyList<Rule> Rules { get; } =
    [
        new NoEmptyCatch(),
        new NoSwallowedError(),
        new NoBroadCatch(),
        new RequireErrorCause(),
        new LogErrorObject(),
        new NoGenericError(),
        new NoConsoleError(),
    ];
}
