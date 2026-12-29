using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using ErrorVisibility.Analyzers;
using ErrorVisibility.Analyzers.Rules;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;

namespace ErrorVisibility.Tree;

/// <summary>The project's `.globalconfig`: logger names, rule options, and the rules that are off.</summary>
internal sealed class LintConfig(Settings settings, IReadOnlySet<string> off)
{
    public Settings Settings { get; } = settings;

    public static LintConfig Load(string root, TextWriter log)
    {
        var path = Path.Combine(root, ".globalconfig");
        var configs = File.Exists(path) ? [AnalyzerConfig.Parse(File.ReadAllText(path), path)] : Array.Empty<AnalyzerConfig>();
        var global = AnalyzerConfigSet.Create(configs).GlobalConfigOptions;
        var off = global.TreeOptions.Where(option => option.Value == ReportDiagnostic.Suppress).Select(option => option.Key);
        try
        {
            return new LintConfig(Settings.Load(new Options(global.AnalyzerOptions), RuleRegistry.Rules), off.ToHashSet(StringComparer.OrdinalIgnoreCase));
        }
        catch (ConfigException error)
        {
            log.WriteLine($"erv-tree: using the default settings, {path} cannot be used: {error.Message}");
            return new LintConfig(Settings.Load(new Options(ImmutableDictionary<string, string>.Empty), RuleRegistry.Rules), off.ToHashSet(StringComparer.OrdinalIgnoreCase));
        }
    }

    public bool IsOff(string code) => off.Contains(code);

    /// <summary>Whether a `#pragma warning disable` above covers the diagnostic.</summary>
    public static bool IsDisabled(SyntaxTree tree, Diagnostic diagnostic)
    {
        var last = tree.GetRoot().DescendantNodes(_ => true, descendIntoTrivia: true)
            .OfType<PragmaWarningDirectiveTriviaSyntax>()
            .TakeWhile(pragma => pragma.SpanStart < diagnostic.Location.SourceSpan.Start)
            .LastOrDefault(pragma => pragma.ErrorCodes.Count == 0 || pragma.ErrorCodes.Any(code => code.ToString() == diagnostic.Id));
        return last?.DisableOrRestoreKeyword.IsKind(SyntaxKind.DisableKeyword) ?? false;
    }

    private sealed class Options(ImmutableDictionary<string, string> values) : AnalyzerConfigOptions
    {
        public override IEnumerable<string> Keys => values.Keys;

        public override bool TryGetValue(string key, out string value)
        {
            var found = values.TryGetValue(key, out var text);
            value = text ?? "";
            return found;
        }
    }
}
