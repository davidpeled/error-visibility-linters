using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using ErrorVisibility.Analyzers;
using ErrorVisibility.Analyzers.Rules;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Tree;

/// <summary>Reads the error graph of a folder: who calls whom, what is thrown, and who catches it.</summary>
internal sealed class Project
{
    private static readonly HashSet<string> SkippedFolders = new(StringComparer.OrdinalIgnoreCase) { "bin", "obj", "node_modules" };

    private readonly ProjectSymbols _symbols = new();

    private Project()
    {
    }

    public List<Facts> Facts { get; } = [];

    /// <summary>Parses every file. Files that do not parse are named in `log` and skipped.</summary>
    public static Project Read(IEnumerable<string> paths, string root, TextWriter log)
    {
        var project = new Project();
        var trees = new Dictionary<string, SyntaxTree>(StringComparer.Ordinal);
        foreach (var path in SourceFiles(paths))
        {
            var file = Path.GetRelativePath(root, path).Replace('\\', '/');
            var tree = CSharpSyntaxTree.ParseText(File.ReadAllText(path), new CSharpParseOptions(LanguageVersion.Latest), path);
            if (tree.GetDiagnostics().FirstOrDefault(diagnostic => diagnostic.Severity == DiagnosticSeverity.Error) is { } broken)
            {
                log.WriteLine($"erv-tree: skipped {file}:{broken.Location.GetLineSpan().StartLinePosition.Line + 1}: {broken.GetMessage(null)}");
                continue;
            }

            trees[file] = tree;
            project._symbols.Add(file, tree.GetCompilationUnitRoot());
        }

        project._symbols.Link();
        var config = LintConfig.Load(root, log);
        foreach (var function in project._symbols.Functions)
        {
            var facts = new Facts(function);
            new Reader(project._symbols, facts, config.Settings).Read();
            project.Facts.Add(facts);
        }

        foreach (var (file, tree) in trees)
        {
            project.Lint(file, tree, config);
        }

        return project;
    }

    /// <param name="error">Keep only the functions this exception can pass through.</param>
    public Graph ToGraph(string name, string? error)
    {
        var kept = error is null ? Facts : Prune(error);
        var ids = kept.Select(item => item.Function.Id).ToHashSet(StringComparer.Ordinal);
        var functions = kept.Select(item =>
        {
            var function = item.Function;
            var top = function.Node is CompilationUnitSyntax;
            var (start, end, column) = Lines.Of(function.Node);
            var calls = item.Sites
                .Select(site => new GraphCall(site.Line, site.Column, site.Text, site.To.Where(ids.Contains).Distinct().ToList(), site.Guards) { Why = site.Why })
                .Where(call => call.To.Count > 0);
            return new GraphFunction(
                function.Id, function.Name, function.File, top ? 1 : NameLine(function.Node, start), top ? 1 : column, end, top, calls.ToList(), item.Raises, item.Tries, item.Problems);
        });
        var open = kept.SelectMany(item => item.Sites
            .Where(site => site.IsOpen && site.To.Count == 0)
            .Select(site => new GraphOpenCall(item.Function.Id, site.Line, site.Text, site.Candidates)));
        return new Graph(1, "csharp", name, functions.ToList(), ErrorBases(kept), open.ToList());
    }

    /// <summary>The files to read. Tests found in a folder are left out: they would show up as entry points.</summary>
    private static IEnumerable<string> SourceFiles(IEnumerable<string> paths) =>
        paths.Select(Path.GetFullPath).SelectMany(path => File.Exists(path)
            ? [path]
            : Directory.EnumerateFiles(path, "*.cs", SearchOption.AllDirectories).Where(file =>
            {
                var parts = Path.GetRelativePath(path, file).Split(Path.DirectorySeparatorChar);
                return !parts[..^1].Any(part => SkippedFolders.Contains(part) || part.StartsWith('.') || part.EndsWith("Tests", StringComparison.Ordinal)) &&
                    !file.EndsWith("Tests.cs", StringComparison.Ordinal) && !file.EndsWith("Test.cs", StringComparison.Ordinal);
            })).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal);

    /// <summary>The line of the function's name: attributes and doc comments come before it.</summary>
    private static int NameLine(SyntaxNode node, int start) => node switch
    {
        MethodDeclarationSyntax method => Lines.Of(method.Identifier),
        ConstructorDeclarationSyntax constructor => Lines.Of(constructor.Identifier),
        PropertyDeclarationSyntax property => Lines.Of(property.Identifier),
        _ => start,
    };

    /// <summary>Runs the analyzers' rules, so a card can show what they report in its function.</summary>
    private void Lint(string file, SyntaxTree tree, LintConfig config)
    {
        var owners = Facts.Where(item => item.Function.File == file).ToList();
        foreach (var rule in RuleRegistry.Rules.Where(rule => !config.IsOff(rule.Code)))
        {
            var context = new FileContext(tree, config.Settings, Report, CancellationToken.None);
            rule.Check(context, config.Settings.OptionsFor(rule));

            void Report(Diagnostic diagnostic)
            {
                var line = diagnostic.Location.GetLineSpan().StartLinePosition.Line + 1;

                // Outer functions come first, so the last one that holds the line is the innermost.
                var owner = owners.LastOrDefault(item => Lines.Of(item.Function.Node) is var (start, end, _) && start <= line && line <= end);
                if (owner is not null && !LintConfig.IsDisabled(tree, diagnostic))
                {
                    owner.Problems.Add(new Problem(line, $"{rule.Code} {rule.Name}", diagnostic.GetMessage(null)));
                }
            }
        }
    }

    private List<Facts> Prune(string error)
    {
        var callers = Facts
            .SelectMany(item => item.Sites.SelectMany(site => site.To).Select(target => (target, caller: item.Function.Id)))
            .ToLookup(pair => pair.target, pair => pair.caller);
        var keep = new HashSet<string>(StringComparer.Ordinal);
        var queue = new Stack<string>(Facts.Where(item => item.Raises.Any(raise => raise.Error == error)).Select(item => item.Function.Id));
        while (queue.TryPop(out var id))
        {
            if (keep.Add(id))
            {
                foreach (var caller in callers[id])
                {
                    queue.Push(caller);
                }
            }
        }

        return Facts.Where(item => keep.Contains(item.Function.Id)).ToList();
    }

    /// <summary>The base types of every exception the graph names, so a handler can be matched.</summary>
    private Dictionary<string, GraphError> ErrorBases(IEnumerable<Facts> kept)
    {
        var errors = new Dictionary<string, GraphError>(StringComparer.Ordinal);
        var queue = new Stack<string>(kept.SelectMany(item => item.Raises).Select(raise => raise.Error));
        while (queue.TryPop(out var name))
        {
            if (errors.ContainsKey(name))
            {
                continue;
            }

            var written = _symbols.Types.FirstOrDefault(type => type.Name == name)?.Parts
                .SelectMany(part => part.BaseList?.Types ?? [])
                .Select(parent => ProjectSymbols.NameOf(parent.Type))
                .OfType<string>()
                .ToList();
            var bases = written ?? FrameworkBase(name);
            if (bases is { Count: > 0 })
            {
                errors[name] = new GraphError(bases);
                bases.ForEach(queue.Push);
            }
        }

        return errors;
    }

    private static List<string>? FrameworkBase(string name) =>
        FrameworkExceptions.Value.TryGetValue(name, out var parent) ? [parent] : null;

    /// <summary>The exceptions of the runtime this tool runs on, by name, with their base type.</summary>
    private static readonly Lazy<Dictionary<string, string>> FrameworkExceptions = new(() =>
        new[] { typeof(Exception), typeof(Uri), typeof(System.Net.Http.HttpRequestException), typeof(System.Text.Json.JsonException), typeof(KeyNotFoundException), typeof(System.Net.Sockets.SocketException), typeof(InvalidDataException) }
            .Select(type => type.Assembly)
            .Distinct()
            .SelectMany(assembly => assembly.GetExportedTypes())
            .Where(type => type.IsSubclassOf(typeof(Exception)))
            .GroupBy(type => type.Name, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.First().BaseType!.Name, StringComparer.Ordinal));
}
