using System.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace ErrorVisibility.Analyzers.Rules;

/// <summary>ERV004 require-error-cause: exceptions thrown from a `catch` keep the caught one as inner exception.</summary>
internal sealed class RequireErrorCause() : Rule(
    "ERV004",
    "require-error-cause",
    "New exception drops the caught one",
    "Require exceptions thrown from a catch block to pass the caught exception as their inner exception, and rethrow with throw; instead of throw ex;.",
    DiagnosticSeverity.Warning)
{
    public override void Check(FileContext context, RuleOptions options)
    {
        foreach (var handler in context.Handlers)
        {
            foreach (var node in handler.Nodes(skipScopes: true, skipHandlers: true))
            {
                if (!Handler.IsThrow(node, out var thrown))
                {
                    continue;
                }

                if (node is ThrowStatementSyntax && handler.IsError(thrown))
                {
                    context.Report(
                        this,
                        node,
                        $"`throw {handler.Name};` resets the stack trace to this line. Rethrow with `throw;`.");
                    continue;
                }

                var arguments = Handler.CreationArguments(thrown, out var type);
                if (arguments is null || arguments.Arguments.Any(argument => handler.IsError(argument.Expression)))
                {
                    continue;
                }

                context.Report(
                    this,
                    thrown!,
                    handler.Name is null
                        ? "This new exception drops the exception it replaces, and the catch does not name it. Write " +
                          "`catch (SomeException ex)` and pass `ex` as the inner exception."
                        : $"This new exception drops the exception it replaces, with its stack trace. Pass it as the " +
                          $"inner exception: `new {(type.Length == 0 ? "Exception" : type)}(message, {handler.Name})`.");
            }
        }
    }
}
