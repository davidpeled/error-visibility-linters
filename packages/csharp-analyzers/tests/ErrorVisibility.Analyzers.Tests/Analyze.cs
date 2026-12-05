using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Diagnostics;

namespace ErrorVisibility.Analyzers.Tests;

/// <summary>Runs the analyzer over in-memory files, as the compiler would for one project.</summary>
internal static class Analyze
{
    /// <summary>The project folder of the files under test.</summary>
    public const string ProjectDir = "/repo/src/Ordering/";

    private static readonly Lazy<ImmutableArray<MetadataReference>> FrameworkReferences = new(() =>
        ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!)
            .Split(Path.PathSeparator)
            .Where(path => path.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToImmutableArray());

    public static IReadOnlyList<MetadataReference> Framework => FrameworkReferences.Value;

    /// <summary>Problems in one file at `path` (relative to the project folder).</summary>
    public static IReadOnlyList<Diagnostic> File(string path, string source, IReadOnlyDictionary<string, string>? settings = null) =>
        Files([(path, source)], settings);

    /// <summary>Problems in `source`, a file that is wrapped in a class and a method: `void Run() { ... }`.</summary>
    public static IReadOnlyList<Diagnostic> Method(string body, IReadOnlyDictionary<string, string>? settings = null) =>
        File("Code.cs", Wrap(body), settings);

    /// <summary>The usings, class and method `Method` wraps a body in: the body starts on line 14.</summary>
    public static string Wrap(string body) => $$"""
        using System;
        using System.Diagnostics;
        using System.IO;
        using System.Threading.Tasks;

        namespace Ordering;

        public static class Code
        {
            private static readonly Logger logger = new();

            public static void Run()
            {
        {{body}}
            }
        }

        public sealed class Logger
        {
            public void LogError(string message, params object[] args) { }
            public void LogError(Exception exception, string message, params object[] args) { }
            public void LogWarning(string message, params object[] args) { }
            public void LogWarning(Exception exception, string message, params object[] args) { }
            public void Error(Exception exception, string message) { }
        }

        public sealed class OrderException(string message, Exception? inner = null) : Exception(message, inner);
        """;

    /// <summary>Problems in several files compiled together.</summary>
    public static IReadOnlyList<Diagnostic> Files(
        IEnumerable<(string Path, string Source)> files,
        IReadOnlyDictionary<string, string>? settings = null,
        string projectDir = ProjectDir,
        string assemblyName = "Ordering",
        IEnumerable<MetadataReference>? references = null)
    {
        var parse = new CSharpParseOptions(LanguageVersion.Latest);
        var trees = files.Select(file => CSharpSyntaxTree.ParseText(
            file.Source,
            parse,
            path: Path.IsPathRooted(file.Path) ? file.Path : projectDir + file.Path));
        var compilation = CSharpCompilation.Create(
            assemblyName,
            trees,
            (references ?? []).Concat(Framework),
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, nullableContextOptions: NullableContextOptions.Enable));
        return Run(compilation, settings);
    }

    public static IReadOnlyList<Diagnostic> Run(Compilation compilation, IReadOnlyDictionary<string, string>? settings)
    {
        var globals = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var pair in settings ?? new Dictionary<string, string>())
        {
            globals[pair.Key] = pair.Value;
        }

        var options = new AnalyzerOptions([], new OptionsProvider(globals));
        var analyzers = ImmutableArray.Create<DiagnosticAnalyzer>(new ErrorVisibilityAnalyzer());
        return compilation.WithAnalyzers(analyzers, options)
            .GetAnalyzerDiagnosticsAsync()
            .GetAwaiter()
            .GetResult()
            .OrderBy(diagnostic => diagnostic.Location.SourceTree?.FilePath, StringComparer.Ordinal)
            .ThenBy(diagnostic => diagnostic.Location.SourceSpan.Start)
            .ToList();
    }

    /// <summary>`ERV003 4:1`: the code and the 1-based line and column, for compact assertions.</summary>
    public static string[] Brief(this IEnumerable<Diagnostic> diagnostics) =>
        diagnostics.Select(diagnostic =>
        {
            var position = diagnostic.Location.GetLineSpan().StartLinePosition;
            return $"{diagnostic.Id} {position.Line + 1}:{position.Character + 1}";
        }).ToArray();

    public static string[] Codes(this IEnumerable<Diagnostic> diagnostics) =>
        diagnostics.Select(diagnostic => diagnostic.Id).ToArray();

    public static string[] Codes(this IEnumerable<Diagnostic> diagnostics, string code) =>
        diagnostics.Where(diagnostic => diagnostic.Id == code).Select(diagnostic => diagnostic.Id).ToArray();

    public static IReadOnlyList<Diagnostic> Only(this IEnumerable<Diagnostic> diagnostics, string code) =>
        diagnostics.Where(diagnostic => diagnostic.Id == code).ToList();

    public static IReadOnlyDictionary<string, string> Settings(params (string Key, string Value)[] pairs) =>
        pairs.ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);

    private sealed class OptionsProvider(IReadOnlyDictionary<string, string> globals) : AnalyzerConfigOptionsProvider
    {
        public override AnalyzerConfigOptions GlobalOptions { get; } = new Options(globals);

        public override AnalyzerConfigOptions GetOptions(SyntaxTree tree) => Options.Empty;

        public override AnalyzerConfigOptions GetOptions(AdditionalText textFile) => Options.Empty;
    }

    private sealed class Options(IReadOnlyDictionary<string, string> values) : AnalyzerConfigOptions
    {
        public static readonly Options Empty = new(new Dictionary<string, string>());

        public override IEnumerable<string> Keys => values.Keys;

        public override bool TryGetValue(string key, out string value)
        {
            foreach (var pair in values)
            {
                if (KeyComparer.Equals(pair.Key, key))
                {
                    value = pair.Value;
                    return true;
                }
            }

            value = "";
            return false;
        }
    }
}
