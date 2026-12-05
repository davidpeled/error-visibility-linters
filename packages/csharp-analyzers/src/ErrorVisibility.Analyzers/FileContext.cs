using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Text;

namespace ErrorVisibility.Analyzers;

/// <summary>One file being analyzed. Its `catch` clauses are found once and shared by every rule.</summary>
internal sealed class FileContext(
    SyntaxTree tree,
    Settings settings,
    Action<Diagnostic> report,
    CancellationToken cancellationToken)
{
    private IReadOnlyList<Handler>? _handlers;

    public SyntaxTree Tree { get; } = tree;

    public CompilationUnitSyntax Root => Tree.GetCompilationUnitRoot(CancellationToken);

    public Settings Settings { get; } = settings;

    public CancellationToken CancellationToken { get; } = cancellationToken;

    /// <summary>Every `catch` clause in the file, in source order.</summary>
    public IReadOnlyList<Handler> Handlers =>
        _handlers ??= Root.DescendantNodes().OfType<CatchClauseSyntax>().Select(node => new Handler(node)).ToList();

    public void Report(Rule rule, SyntaxNode node, string message) => Report(rule, node.GetLocation(), message);

    public void Report(Rule rule, SyntaxToken token, string message) => Report(rule, token.GetLocation(), message);

    public static Location TopOf(SyntaxTree tree) => Location.Create(tree, new TextSpan(0, 0));

    private void Report(Rule rule, Location location, string message) =>
        report(Diagnostic.Create(rule.Descriptor, location, message));
}
