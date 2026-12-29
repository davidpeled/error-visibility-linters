using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Tree;

/// <summary>A type of the project; the parts of a partial type are one.</summary>
internal sealed class TypeInfo(string name)
{
    public string Name { get; } = name;

    public List<TypeDeclarationSyntax> Parts { get; } = [];

    public List<Function> Methods { get; } = [];

    /// <summary>The written types of fields, properties and primary constructor parameters.</summary>
    public Dictionary<string, TypeSyntax> Members { get; } = new(StringComparer.Ordinal);

    public List<TypeInfo> Bases { get; } = [];

    public List<TypeInfo> Derived { get; } = [];
}

/// <summary>A method, constructor, accessor, operator or local function, or the top-level statements of a file.</summary>
internal sealed class Function(string id, string name, string simpleName, string file, SyntaxNode node, Function? parent, TypeInfo? type)
{
    private Dictionary<string, SyntaxNode?>? _variables;

    public string Id { get; } = id;

    public string Name { get; } = name;

    public string SimpleName { get; } = simpleName;

    public string File { get; } = file;

    public SyntaxNode Node { get; } = node;

    public Function? Parent { get; } = parent;

    public TypeInfo? Type { get; } = type;

    public List<Function> Locals { get; } = [];

    public SeparatedSyntaxList<ParameterSyntax> Parameters => Node switch
    {
        BaseMethodDeclarationSyntax method => method.ParameterList.Parameters,
        LocalFunctionStatementSyntax local => local.ParameterList.Parameters,
        _ => default,
    };

    public TypeSyntax? ReturnType => Node switch
    {
        MethodDeclarationSyntax method => method.ReturnType,
        LocalFunctionStatementSyntax local => local.ReturnType,
        _ => null,
    };

    public bool IsExtension => Parameters.FirstOrDefault()?.Modifiers.Any(SyntaxKind.ThisKeyword) ?? false;

    /// <summary>Whether it returns a task: its exceptions reach only a caller that awaits it.</summary>
    public bool IsAsync => ReturnType is { } type && ProjectSymbols.NameOf(type) is "Task" or "ValueTask";

    /// <summary>Parameters and local variables, with the type or the value they are declared with.</summary>
    public IReadOnlyDictionary<string, SyntaxNode?> Variables => _variables ??= ReadVariables();

    /// <summary>The nodes that run as part of this function: not those of local functions.</summary>
    public IEnumerable<SyntaxNode> OwnNodes() =>
        Node.DescendantNodes(node => node == Node || (node is not LocalFunctionStatementSyntax && !IsTypeInFile(node)));

    private static bool IsTypeInFile(SyntaxNode node) => node is BaseTypeDeclarationSyntax or BaseNamespaceDeclarationSyntax;

    private Dictionary<string, SyntaxNode?> ReadVariables()
    {
        var found = new Dictionary<string, SyntaxNode?>(StringComparer.Ordinal);
        foreach (var parameter in Parameters)
        {
            found[parameter.Identifier.Text] = parameter.Type;
        }

        foreach (var node in OwnNodes())
        {
            switch (node)
            {
                case VariableDeclaratorSyntax { Parent: VariableDeclarationSyntax declaration } variable:
                    found[variable.Identifier.Text] = declaration.Type.IsVar ? variable.Initializer?.Value : declaration.Type;
                    break;
                case SingleVariableDesignationSyntax { Parent: DeclarationExpressionSyntax { Type: var type } } variable:
                    found[variable.Identifier.Text] = type.IsVar ? null : type;
                    break;
                case SingleVariableDesignationSyntax { Parent: DeclarationPatternSyntax { Type: var type } } variable:
                    found[variable.Identifier.Text] = type;
                    break;
                case SingleVariableDesignationSyntax variable:
                    found[variable.Identifier.Text] = null;
                    break;
                case ForEachStatementSyntax loop:
                    found[loop.Identifier.Text] = loop.Type.IsVar ? null : loop.Type;
                    break;
                case ParameterSyntax { Parent.Parent: AnonymousFunctionExpressionSyntax } or ParameterSyntax { Parent: SimpleLambdaExpressionSyntax }:
                    var parameter = (ParameterSyntax)node;
                    found[parameter.Identifier.Text] = parameter.Type;
                    break;
            }
        }

        return found;
    }
}

/// <summary>What the syntax says about the type of an expression.</summary>
internal readonly record struct Known(TypeInfo? Type, bool IsExternal)
{
    /// <summary>The code does not say: `var x = Get();` of something unknown.</summary>
    public static readonly Known Nothing;

    /// <summary>A type from outside the project: its methods are not in the tree.</summary>
    public static readonly Known External = new(null, true);

    public static Known Of(TypeInfo? type) => type is null ? External : new(type, false);
}

/// <summary>
/// The types and functions of a project, looked up by name. Syntax only, like the analyzers: a type is what a
/// declaration, a `new` or a return type says, and where the code does not say, the answer is "nothing", never a guess.
/// </summary>
internal sealed class ProjectSymbols
{
    private static readonly HashSet<string> Wrappers = new(StringComparer.Ordinal) { "Task", "ValueTask", "Lazy" };

    private readonly Dictionary<string, TypeInfo> _types = new(StringComparer.Ordinal);
    private readonly HashSet<string> _ids = new(StringComparer.Ordinal);
    private readonly HashSet<SyntaxNode> _typing = [];

    public List<Function> Functions { get; } = [];

    public IEnumerable<TypeInfo> Types => _types.Values;

    public static string? NameOf(TypeSyntax? type) => type switch
    {
        NullableTypeSyntax nullable => NameOf(nullable.ElementType),
        SimpleNameSyntax simple => simple.Identifier.Text,
        QualifiedNameSyntax qualified => qualified.Right.Identifier.Text,
        AliasQualifiedNameSyntax alias => alias.Name.Identifier.Text,
        _ => null,
    };

    public void Add(string file, CompilationUnitSyntax root)
    {
        if (root.Members.OfType<GlobalStatementSyntax>().Any())
        {
            var top = AddFunction(file, "<top level>", Path.GetFileName(file), "<top level>", root, null);
            foreach (var statement in root.Members.OfType<GlobalStatementSyntax>())
            {
                AddLocals(statement, top, "");
            }
        }

        foreach (var declaration in root.DescendantNodes().OfType<TypeDeclarationSyntax>())
        {
            AddType(file, declaration);
        }
    }

    /// <summary>Connects types to their project bases, once every file is added.</summary>
    public void Link()
    {
        foreach (var type in Types)
        {
            foreach (var written in type.Parts.SelectMany(part => part.BaseList?.Types ?? []))
            {
                if (Find(written.Type) is { } parent && parent != type && !type.Bases.Contains(parent))
                {
                    type.Bases.Add(parent);
                    parent.Derived.Add(type);
                }
            }
        }
    }

    public TypeInfo? Find(TypeSyntax? type) => NameOf(type) is { } name && _types.TryGetValue(name, out var found) ? found : null;

    /// <summary>The type an expression has, as far as declarations tell.</summary>
    public Known TypeOf(ExpressionSyntax expression, Function scope)
    {
        if (!_typing.Add(expression))
        {
            return Known.Nothing;
        }

        try
        {
            return expression switch
            {
                ThisExpressionSyntax => Known.Of(scope.Type),
                BaseExpressionSyntax => Known.Of(scope.Type?.Bases.FirstOrDefault()),
                ParenthesizedExpressionSyntax inner => TypeOf(inner.Expression, scope),
                AwaitExpressionSyntax awaited => TypeOf(awaited.Expression, scope),
                PostfixUnaryExpressionSyntax postfix => TypeOf(postfix.Operand, scope),
                CastExpressionSyntax cast => Known.Of(Find(cast.Type)),
                ObjectCreationExpressionSyntax creation => Known.Of(Find(creation.Type)),
                IdentifierNameSyntax name => TypeOfName(name, scope),
                MemberAccessExpressionSyntax access => TypeOfMember(access, scope),
                InvocationExpressionSyntax call => TypeOfCall(call, scope),
                BinaryExpressionSyntax or ConditionalExpressionSyntax or SwitchExpressionSyntax
                    or ElementAccessExpressionSyntax or ConditionalAccessExpressionSyntax
                    or ImplicitObjectCreationExpressionSyntax => Known.Nothing,
                _ => Known.External,
            };
        }
        finally
        {
            _typing.Remove(expression);
        }
    }

    /// <summary>The project functions a call runs. Empty when the code does not say.</summary>
    public IReadOnlyList<Function> Targets(ExpressionSyntax called, int arguments, Function scope)
    {
        switch (called)
        {
            case SimpleNameSyntax simple:
                var name = simple.Identifier.Text;
                for (var current = scope; current is not null; current = current.Parent)
                {
                    if (current.Locals.Find(local => local.SimpleName == name) is { } local)
                    {
                        return [local];
                    }

                    if (current.Variables.ContainsKey(name))
                    {
                        return [];
                    }
                }

                return scope.Type is null ? [] : Methods(scope.Type, name, arguments);
            case MemberAccessExpressionSyntax { Name.Identifier.Text: var member } access:
                var known = TypeOf(access.Expression, scope);
                var found = known.Type is null ? [] : access.Expression is BaseExpressionSyntax
                    ? Methods(known.Type, member, arguments, overrides: false)
                    : Methods(known.Type, member, arguments);
                return found.Count > 0 ? found : Extensions(member, arguments);
            default:
                return [];
        }
    }

    /// <summary>The constructors `new T(...)` can run.</summary>
    public IReadOnlyList<Function> Constructors(TypeSyntax type, int arguments) =>
        Find(type) is { } found ? Fitting(found.Methods.Where(method => method.Node is ConstructorDeclarationSyntax), arguments) : [];

    private static bool HasBody(Function function) => function.Node switch
    {
        BaseMethodDeclarationSyntax method => method.Body is not null || method.ExpressionBody is not null,
        _ => true,
    };

    /// <summary>The overloads that take this many arguments, or all of them when none does.</summary>
    private static List<Function> Fitting(IEnumerable<Function> overloads, int arguments)
    {
        var all = overloads.ToList();
        var fitting = all.Where(function =>
        {
            var parameters = function.Parameters;
            var required = parameters.Count(parameter => parameter.Default is null && !parameter.Modifiers.Any(SyntaxKind.ParamsKeyword));
            var open = parameters.Any(parameter => parameter.Modifiers.Any(SyntaxKind.ParamsKeyword));
            return required <= arguments && (open || arguments <= parameters.Count);
        }).ToList();
        return fitting.Count > 0 ? fitting : all;
    }

    /// <summary>The methods a call of `name` on a `type` can run: its own or inherited ones, and every override.</summary>
    private static List<Function> Methods(TypeInfo type, string name, int arguments, bool overrides = true)
    {
        var found = new List<Function>();
        var up = new Queue<TypeInfo>([type]);
        var seen = new HashSet<TypeInfo>();
        while (up.TryDequeue(out var current))
        {
            if (!seen.Add(current))
            {
                continue;
            }

            var own = Fitting(current.Methods.Where(method => method.SimpleName == name), arguments);
            if (own.Count > 0)
            {
                found.AddRange(own);
                break;
            }

            current.Bases.ForEach(up.Enqueue);
        }

        var down = new Stack<TypeInfo>(overrides ? type.Derived : []);
        while (down.TryPop(out var current))
        {
            if (seen.Add(current))
            {
                found.AddRange(Fitting(current.Methods.Where(method => method.SimpleName == name), arguments));
                current.Derived.ForEach(down.Push);
            }
        }

        return found.Where(HasBody).Distinct().ToList();
    }

    private List<Function> Extensions(string name, int arguments)
    {
        var named = Functions.Where(function => function.SimpleName == name && function.IsExtension).ToList();
        return named.Count == 0 ? named : Fitting(named, arguments + 1);
    }

    private Known TypeOfName(IdentifierNameSyntax name, Function scope)
    {
        var text = name.Identifier.Text;
        for (var current = scope; current is not null; current = current.Parent)
        {
            if (current.Variables.TryGetValue(text, out var declared))
            {
                return Declared(declared, current);
            }
        }

        if (scope.Type is { } type && Member(type, text) is { } member)
        {
            return Annotation(member);
        }

        // Not a variable: a type of the project (a static call), or something from outside.
        return _types.TryGetValue(text, out var found) ? Known.Of(found) : Known.External;
    }

    private Known Declared(SyntaxNode? declared, Function scope) => declared switch
    {
        TypeSyntax type when declared.Parent is not EqualsValueClauseSyntax => Annotation(type),
        ExpressionSyntax value => TypeOf(value, scope),
        _ => Known.Nothing,
    };

    private Known TypeOfMember(MemberAccessExpressionSyntax access, Function scope)
    {
        var name = access.Name.Identifier.Text;
        var known = TypeOf(access.Expression, scope);
        if (known.Type is not null)
        {
            return Member(known.Type, name) is { } member ? Annotation(member) : Known.Nothing;
        }

        // `Ordering.Domain.OrderService`: a qualified name of a project type.
        return known.IsExternal && _types.TryGetValue(name, out var found) ? Known.Of(found) : known;
    }

    private Known TypeOfCall(InvocationExpressionSyntax call, Function scope)
    {
        if (call.Expression is MemberAccessExpressionSyntax { Name.Identifier.Text: "ConfigureAwait" } configured)
        {
            return TypeOf(configured.Expression, scope);
        }

        if (Targets(call.Expression, call.ArgumentList.Arguments.Count, scope) is [var target, ..])
        {
            return target.ReturnType is { } returned ? Annotation(returned) : Known.External;
        }

        return call.Expression is MemberAccessExpressionSyntax access && !TypeOf(access.Expression, scope).IsExternal
            ? Known.Nothing
            : Known.External;
    }

    /// <summary>The type a declaration names. `Task&lt;T&gt;` and `T?` are T.</summary>
    private Known Annotation(TypeSyntax type)
    {
        var inner = type is NullableTypeSyntax nullable ? nullable.ElementType : type;
        inner = inner is QualifiedNameSyntax qualified ? qualified.Right : inner;
        return inner is GenericNameSyntax { TypeArgumentList.Arguments: [var only] } generic && Wrappers.Contains(generic.Identifier.Text)
            ? Annotation(only)
            : Known.Of(Find(inner));
    }

    private static TypeSyntax? Member(TypeInfo type, string name)
    {
        var queue = new Queue<TypeInfo>([type]);
        var seen = new HashSet<TypeInfo>();
        while (queue.TryDequeue(out var current))
        {
            if (current.Members.TryGetValue(name, out var found))
            {
                return found;
            }

            if (seen.Add(current))
            {
                current.Bases.ForEach(queue.Enqueue);
            }
        }

        return null;
    }

    private void AddType(string file, TypeDeclarationSyntax declaration)
    {
        var name = declaration.Identifier.Text;
        if (!_types.TryGetValue(name, out var type))
        {
            _types[name] = type = new TypeInfo(name);
        }

        type.Parts.Add(declaration);
        foreach (var parameter in declaration.ParameterList?.Parameters ?? [])
        {
            if (parameter.Type is not null)
            {
                type.Members[parameter.Identifier.Text] = parameter.Type;
            }
        }

        foreach (var member in declaration.Members)
        {
            switch (member)
            {
                case FieldDeclarationSyntax field:
                    foreach (var variable in field.Declaration.Variables)
                    {
                        type.Members[variable.Identifier.Text] = field.Declaration.Type;
                    }

                    break;
                case BaseMethodDeclarationSyntax method:
                    var simple = method switch
                    {
                        MethodDeclarationSyntax named => named.Identifier.Text,
                        ConstructorDeclarationSyntax => ".ctor",
                        DestructorDeclarationSyntax => "~" + name,
                        _ => "operator",
                    };
                    AddLocals(method, AddFunction(file, $"{name}.{simple}", method is ConstructorDeclarationSyntax ? $"new {name}" : $"{name}.{simple}", simple, method, type), $"{name}.{simple}.");
                    break;
                case BasePropertyDeclarationSyntax property:
                    var propertyName = (property as PropertyDeclarationSyntax)?.Identifier.Text ?? "this[]";
                    type.Members[propertyName] = property.Type;
                    if (property.AccessorList?.Accessors.Any(accessor => accessor.Body is not null || accessor.ExpressionBody is not null) ??
                        property is PropertyDeclarationSyntax { ExpressionBody: not null } or IndexerDeclarationSyntax { ExpressionBody: not null })
                    {
                        AddFunction(file, $"{name}.{propertyName}", $"{name}.{propertyName}", propertyName, property, type);
                    }

                    break;
            }
        }
    }

    private Function AddFunction(string file, string idName, string name, string simpleName, SyntaxNode node, TypeInfo? type)
    {
        var function = new Function(UniqueId(file, idName, node), name, simpleName, file, node, null, type);
        Functions.Add(function);
        type?.Methods.Add(function);
        return function;
    }

    private void AddLocals(SyntaxNode node, Function owner, string prefix)
    {
        foreach (var local in node.DescendantNodes(child => child == node || child is not LocalFunctionStatementSyntax).OfType<LocalFunctionStatementSyntax>())
        {
            var name = local.Identifier.Text;

            // A local function belongs to its method, not to the type's methods.
            var function = new Function(UniqueId(owner.File, prefix + name, local), prefix + name, name, owner.File, local, owner, owner.Type);
            Functions.Add(function);
            owner.Locals.Add(function);
            AddLocals(local, function, $"{prefix}{name}.");
        }
    }

    private string UniqueId(string file, string name, SyntaxNode node)
    {
        var id = $"{file}#{name}";
        if (!_ids.Add(id))
        {
            id = $"{id}@{Lines.Of(node).Start}";
            _ids.Add(id);
        }

        return id;
    }
}

/// <summary>1-based lines and columns.</summary>
internal static class Lines
{
    public static (int Start, int End, int Column) Of(SyntaxNode node)
    {
        var span = node.SyntaxTree.GetLineSpan(node.Span);
        return (span.StartLinePosition.Line + 1, span.EndLinePosition.Line + 1, span.StartLinePosition.Character + 1);
    }

    public static int Of(SyntaxToken token) => token.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
}
