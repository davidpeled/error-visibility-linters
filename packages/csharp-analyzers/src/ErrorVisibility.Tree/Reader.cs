using System;
using System.Collections.Generic;
using System.Linq;
using ErrorVisibility.Analyzers;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Tree;

/// <summary>One call in the source, resolved or not. The notes can link any of them.</summary>
internal sealed class Site(int line, int column, string text, IReadOnlyList<int> guards)
{
    public int Line { get; } = line;

    public int Column { get; } = column;

    public string Text { get; } = text;

    public IReadOnlyList<int> Guards { get; } = guards;

    public List<string> To { get; } = [];

    public IReadOnlyList<string> Candidates { get; set; } = [];

    /// <summary>Whether the call may lead into the project although the parser could not follow it.</summary>
    public bool IsOpen { get; set; }

    public string? Why { get; set; }
}

/// <summary>What one function does with errors.</summary>
internal sealed class Facts(Function function)
{
    public Function Function { get; } = function;

    public List<Site> Sites { get; } = [];

    public List<Raise> Raises { get; } = [];

    public List<Try> Tries { get; } = [];

    public List<Problem> Problems { get; } = [];
}

/// <summary>Walks one function's own code, tracking the `try` blocks around each node.</summary>
internal sealed class Reader(ProjectSymbols symbols, Facts facts, Settings settings) : CSharpSyntaxWalker
{
    private const int TextLimit = 160;

    /// <summary>The `try` blocks whose handlers see an exception thrown here, innermost first.</summary>
    private IReadOnlyList<int> _guards = [];

    private (int Try, int Clause, string? Name)? _inside;

    public void Read()
    {
        if (facts.Function.Node is CompilationUnitSyntax root)
        {
            foreach (var statement in root.Members.OfType<GlobalStatementSyntax>())
            {
                Visit(statement);
            }

            return;
        }

        foreach (var child in facts.Function.Node.ChildNodes())
        {
            Visit(child);
        }
    }

    public override void VisitLocalFunctionStatement(LocalFunctionStatementSyntax node)
    {
        // A function of its own.
    }

    public override void VisitTryStatement(TryStatementSyntax node)
    {
        var index = facts.Tries.Count;
        var handlers = node.Catches.Select(clause => new Handler(clause)).ToList();
        facts.Tries.Add(new Try(Lines.Of(node).Start, handlers.Select(ReadClause).ToList()));

        var outer = (_guards, _inside);
        _guards = handlers.Count > 0 ? [index, .. outer._guards] : outer._guards;
        Visit(node.Block);
        _guards = outer._guards;
        for (var clause = 0; clause < handlers.Count; clause++)
        {
            _inside = (index, clause, handlers[clause].Name);
            Visit(handlers[clause].Block);
        }

        _inside = outer._inside;
        Visit(node.Finally);
    }

    public override void VisitThrowStatement(ThrowStatementSyntax node)
    {
        ReadThrow(node, node.Expression);
        base.VisitThrowStatement(node);
    }

    public override void VisitThrowExpression(ThrowExpressionSyntax node)
    {
        ReadThrow(node, node.Expression);
        base.VisitThrowExpression(node);
    }

    public override void VisitInvocationExpression(InvocationExpressionSyntax node)
    {
        var scope = facts.Function;
        var targets = symbols.Targets(node.Expression, node.ArgumentList.Arguments.Count, scope);
        var site = AddSite(node, node.Expression, targets);
        if (targets.Count == 0)
        {
            Leave(site, node.Expression);
        }

        base.VisitInvocationExpression(node);
    }

    public override void VisitObjectCreationExpression(ObjectCreationExpressionSyntax node)
    {
        AddSite(node, node.Type, symbols.Constructors(node.Type, node.ArgumentList?.Arguments.Count ?? 0), "new ");
        base.VisitObjectCreationExpression(node);
    }

    private static string ErrorName(ExpressionSyntax thrown) => thrown switch
    {
        ObjectCreationExpressionSyntax creation => ProjectSymbols.NameOf(creation.Type) ?? Short(creation.Type.ToString()),
        ParenthesizedExpressionSyntax inner => ErrorName(inner.Expression),
        InvocationExpressionSyntax { Expression: MemberAccessExpressionSyntax access } => access.Name.Identifier.Text,
        _ => Short(thrown.ToString()),
    };

    private static string Short(string text) => text.Length > TextLimit ? text[..TextLimit] + "..." : text;

    /// <summary>Whether the statement around a call awaits it, through `.ConfigureAwait(false)` or `Task.WhenAll`.</summary>
    private static bool IsAwaited(SyntaxNode call) =>
        call.Ancestors().TakeWhile(node => node is not (StatementSyntax or AnonymousFunctionExpressionSyntax)).Any(node => node is AwaitExpressionSyntax) ||
        call.Parent is MemberAccessExpressionSyntax { Name.Identifier.Text: "Result" or "Wait" or "GetAwaiter" };

    private Clause ReadClause(Handler handler)
    {
        // `[LoggerMessage]` methods log too, but only their attribute says so: `PaymentFailed(logger, ex, id)`.
        var logs = handler.Nodes(skipScopes: true, skipHandlers: true)
            .OfType<InvocationExpressionSyntax>()
            .Where(call => Handler.IsLogCall(call, settings) || IsLoggerMessage(call))
            .Select(call => Lines.Of(call).Start);
        var written = handler.Node.Declaration?.Type;
        return new Clause(
            Lines.Of(handler.Node).Start,
            written is null ? [] : [ProjectSymbols.NameOf(written) ?? written.ToString()],
            logs.ToList(),
            [],
            handler.ReadsError,
            handler.Node.Filter is not null);
    }

    private bool IsLoggerMessage(InvocationExpressionSyntax call)
    {
        var name = call.Expression switch
        {
            IdentifierNameSyntax simple => simple.Identifier.Text,
            MemberAccessExpressionSyntax access => access.Name.Identifier.Text,
            _ => null,
        };
        return name is not null && symbols.Functions.Any(function =>
            function.SimpleName == name &&
            function.Node is MethodDeclarationSyntax method &&
            method.AttributeLists.SelectMany(list => list.Attributes).Any(attribute => ProjectSymbols.NameOf(attribute.Name) is "LoggerMessage" or "LoggerMessageAttribute"));
    }

    private void ReadThrow(SyntaxNode node, ExpressionSyntax? thrown)
    {
        var (line, _, column) = Lines.Of(node);
        if (_inside is { } inside && (thrown is null || (thrown is IdentifierNameSyntax name && name.Identifier.Text == inside.Name)))
        {
            facts.Tries[inside.Try].Catches[inside.Clause].Rethrows.Add(line);
            return;
        }

        var text = node.SyntaxTree.GetText().Lines[line - 1].ToString().Trim();
        facts.Raises.Add(new Raise(
            line,
            column,
            thrown is null ? "the current exception" : ErrorName(thrown),
            Short(text),
            _guards,
            _inside is { } around ? [around.Try, around.Clause] : null));
    }

    private Site AddSite(SyntaxNode call, SyntaxNode called, IReadOnlyList<Function> targets, string prefix = "")
    {
        // In a chain over several lines, the line of the method's name is the one to open.
        var name = called is MemberAccessExpressionSyntax access ? access.Name : called;
        var (line, _, _) = Lines.Of(name);
        var (start, _, column) = Lines.Of(call);
        var text = called.ToString();
        text = text.Contains('\n', StringComparison.Ordinal) ? "..." + text[(text.LastIndexOf('\n') + 1)..].Trim() : text;

        // A task nobody awaits here fails later, outside the `try` around the call.
        var detached = targets.Count > 0 && targets.All(target => target.IsAsync) && !IsAwaited(call);
        var site = new Site(line, start == line ? column : 1, prefix + Short(text), detached ? [] : _guards);
        site.To.AddRange(targets.Select(target => target.Id));
        facts.Sites.Add(site);
        return site;
    }

    /// <summary>Marks a call that may still lead into the project, for the notes to settle.</summary>
    private void Leave(Site site, ExpressionSyntax called)
    {
        var scope = facts.Function;
        if (called is MemberAccessExpressionSyntax access)
        {
            var known = symbols.TypeOf(access.Expression, scope);
            if (!known.IsExternal && known.Type is null)
            {
                var name = access.Name.Identifier.Text;
                site.Candidates = symbols.Types.SelectMany(type => type.Methods).Where(method => method.SimpleName == name).Select(method => method.Id).ToList();
                site.IsOpen = site.Candidates.Count > 0;
            }
        }
        else if (called is IdentifierNameSyntax { Identifier.Text: var name })
        {
            // A call of a delegate in a variable, a parameter or a field: `next(context)`.
            var isVariable = scope.Type?.Members.ContainsKey(name) ?? false;
            for (var current = scope; current is not null && !isVariable; current = current.Parent)
            {
                isVariable = current.Variables.ContainsKey(name);
            }

            site.IsOpen = isVariable;
        }
    }
}
