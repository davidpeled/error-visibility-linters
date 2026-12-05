using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers;

/// <summary>Name helpers shared by settings and the rules.</summary>
internal static class Names
{
    /// <summary>Lower-cases and drops leading `_`, so `_logger`, `Logger` and `logger` compare equal.</summary>
    public static string NormalizeLogger(string value) => value.TrimStart('_').ToLowerInvariant();

    /// <summary>The last identifier of a type: `Exception` for `Exception`, `System.Exception` and `global::System.Exception`.</summary>
    public static string? LastName(TypeSyntax? type) => type switch
    {
        SimpleNameSyntax simple => simple.Identifier.Text,
        QualifiedNameSyntax qualified => qualified.Right.Identifier.Text,
        AliasQualifiedNameSyntax alias => alias.Name.Identifier.Text,
        _ => null,
    };
}
