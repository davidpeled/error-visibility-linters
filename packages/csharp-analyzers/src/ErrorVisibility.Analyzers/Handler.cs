using System.Collections.Generic;
using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers;

/// <summary>
/// One `catch` clause and the facts the rules ask about it. The counterpart of `utils/handlers.ts` in the ESLint
/// plugin. Nothing here binds symbols: names are compared as written.
/// </summary>
internal sealed class Handler(CatchClauseSyntax node)
{
    private List<SyntaxNode>? _nodes;
    private bool? _throws;
    private bool? _readsError;

    public CatchClauseSyntax Node { get; } = node;

    public BlockSyntax Block => Node.Block;

    /// <summary>The caught exception's variable, or null for `catch`, `catch (IOException)`.</summary>
    public string? Name =>
        Node.Declaration is { } declaration && !declaration.Identifier.IsKind(SyntaxKind.None) ? declaration.Identifier.Text : null;

    /// <summary>The last name of the caught type, or null for a bare `catch`.</summary>
    public string? TypeName => Names.LastName(Node.Declaration?.Type);

    /// <summary>A bare `catch` or `catch (Exception)`-like clause with a type from the list, and no `when` filter.</summary>
    public bool CatchesBroadly(IReadOnlyList<string> broadTypes) =>
        Node.Filter is null && (Node.Declaration is null || broadTypes.Contains(TypeName!));

    public bool CatchesOnly(IReadOnlyList<string> types) => TypeName is { } type && types.Contains(type);

    public bool IsEmpty => Block.Statements.Count == 0;

    /// <summary>Whether the clause throws, outside lambdas and local functions.</summary>
    public bool Throws => _throws ??= Nodes(skipScopes: true).Any(node => node is ThrowStatementSyntax or ThrowExpressionSyntax);

    /// <summary>Whether the caught exception is read in the block or the `when` filter.</summary>
    public bool ReadsError => _readsError ??= Name is not null &&
        (Nodes().Any(IsError) || (Node.Filter?.DescendantNodes().Any(IsError) ?? false));

    /// <summary>The nodes of the block, optionally without lambdas, local functions and nested `catch` clauses.</summary>
    public IEnumerable<SyntaxNode> Nodes(bool skipScopes = false, bool skipHandlers = false)
    {
        _nodes ??= Block.DescendantNodes().ToList();
        if (!skipScopes && !skipHandlers)
        {
            return _nodes;
        }

        return Block.DescendantNodes(node => Keep(node, skipScopes, skipHandlers)).Where(node => Keep(node, skipScopes, skipHandlers));
    }

    /// <summary>A read of the caught exception: `ex`, but not the `ex` in `other.ex`, `new { ex = 1 }` or `f(ex: 1)`.</summary>
    public bool IsError(SyntaxNode? node) =>
        Name is not null &&
        node is IdentifierNameSyntax identifier &&
        identifier.Identifier.Text == Name &&
        identifier.Parent is not (NameEqualsSyntax or NameColonSyntax) &&
        !(identifier.Parent is MemberAccessExpressionSyntax access && access.Name == identifier);

    private static bool Keep(SyntaxNode node, bool skipScopes, bool skipHandlers) =>
        !(skipScopes && node is AnonymousFunctionExpressionSyntax or LocalFunctionStatementSyntax) &&
        !(skipHandlers && node is CatchClauseSyntax);

    public static bool IsThrow(SyntaxNode node, out ExpressionSyntax? thrown)
    {
        thrown = node switch
        {
            ThrowStatementSyntax statement => statement.Expression,
            ThrowExpressionSyntax expression => expression.Expression,
            _ => null,
        };
        return node is ThrowStatementSyntax or ThrowExpressionSyntax;
    }

    /// <summary>The arguments of `new X(...)` or `new(...)` (with an empty type), or null for any other expression.</summary>
    public static ArgumentListSyntax? CreationArguments(ExpressionSyntax? expression, out string type)
    {
        switch (expression)
        {
            case ObjectCreationExpressionSyntax creation:
                type = Names.LastName(creation.Type) ?? creation.Type.ToString();
                return creation.ArgumentList ?? SyntaxFactory.ArgumentList();
            case ImplicitObjectCreationExpressionSyntax implicitCreation:
                type = "";
                return implicitCreation.ArgumentList;
            default:
                type = "";
                return null;
        }
    }

    /// <summary>`receiver.Method(...)` where the receiver's last name is a logger and the method a log method.</summary>
    public static bool IsLogCall(InvocationExpressionSyntax invocation, Settings settings)
    {
        if (invocation.Expression is not MemberAccessExpressionSyntax access ||
            !settings.LogMethods.Contains(access.Name.Identifier.Text))
        {
            return false;
        }

        var receiver = access.Expression switch
        {
            IdentifierNameSyntax identifier => identifier.Identifier.Text,
            MemberAccessExpressionSyntax member => member.Name.Identifier.Text,
            _ => null,
        };
        return receiver is not null && settings.Loggers.Contains(Names.NormalizeLogger(receiver));
    }
}
