using System.Collections.Immutable;
using System.Linq;
using System.Runtime.CompilerServices;
using ErrorVisibility.Analyzers.Rules;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.Diagnostics;

namespace ErrorVisibility.Analyzers;

/// <summary>
/// Runs the error visibility rules over each file. Settings are loaded once per compilation; the rules read syntax
/// only, so nothing is bound and no semantic model is built.
/// </summary>
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class ErrorVisibilityAnalyzer : DiagnosticAnalyzer
{
    /// <summary>Reported at the top of each file when an `error_visibility.*` setting cannot be used.</summary>
    internal static readonly DiagnosticDescriptor ConfigError = new(
        "ERV000",
        "Error visibility settings cannot be used",
        "{0}",
        Rule.Category,
        DiagnosticSeverity.Warning,
        isEnabledByDefault: true,
        description: "An error_visibility.* key in the analyzer config is unknown or has a value the analyzers cannot use.",
        helpLinkUri: "https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/getting-started.md#troubleshooting");

    private static readonly ConditionalWeakTable<AnalyzerConfigOptions, SettingsResult> SettingsCache = new();

    /// <inheritdoc />
    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics { get; } =
        RuleRegistry.Rules.Select(rule => rule.Descriptor).Prepend(ConfigError).ToImmutableArray();

    /// <inheritdoc />
    public override void Initialize(AnalysisContext context)
    {
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.EnableConcurrentExecution();
        context.RegisterCompilationStartAction(start =>
        {
            var result = LoadSettings(start.Options.AnalyzerConfigOptionsProvider.GlobalOptions);
            if (result.Error is not null)
            {
                start.RegisterSyntaxTreeAction(tree =>
                    tree.ReportDiagnostic(Diagnostic.Create(ConfigError, FileContext.TopOf(tree.Tree), result.Error)));
                return;
            }

            var settings = result.Settings!;
            start.RegisterSyntaxTreeAction(tree => AnalyzeFile(tree, settings));
        });
    }

    internal static SettingsResult LoadSettings(AnalyzerConfigOptions options) =>
        SettingsCache.GetValue(options, _ =>
        {
            try
            {
                return new SettingsResult(Settings.Load(options, RuleRegistry.Rules), null);
            }
            catch (ConfigException error)
            {
                return new SettingsResult(null, error.Message);
            }
        });

    private static void AnalyzeFile(SyntaxTreeAnalysisContext analysis, Settings settings)
    {
        var file = new FileContext(analysis.Tree, settings, analysis.ReportDiagnostic, analysis.CancellationToken);
        foreach (var rule in RuleRegistry.Rules)
        {
            rule.Check(file, settings.OptionsFor(rule));
        }
    }

    internal sealed class SettingsResult(Settings? settings, string? error)
    {
        public Settings? Settings { get; } = settings;

        public string? Error { get; } = error;
    }
}
