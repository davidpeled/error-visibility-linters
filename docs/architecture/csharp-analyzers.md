# ErrorVisibility.Analyzers: design

Only what differs from the [ESLint plugin's design](eslint-plugin.md).

## Shape

One `DiagnosticAnalyzer` (`ErrorVisibilityAnalyzer`) registers a syntax tree action and runs every rule in
`RuleRegistry` over each file. Rules are plain classes (`Rule` subclasses) with a code, a name, a default
severity and default options, so the rule list, the docs and the tests can be checked against each other
(`PackageTests`). The analyzer targets netstandard2.0 and builds against Microsoft.CodeAnalysis.CSharp 4.8, so it
loads in the .NET 8 SDK, Visual Studio 2022 17.8+ and Rider.

Severities: the ESLint `error` rules are `Warning`, the `warn` rules are `Info`. Teams raise them in
`.globalconfig` (`dotnet_diagnostic.ERV00N.severity`).

## Handlers

A handler is a `catch` block. Its `when` filter counts as part of it. Lambdas, local functions and nested `catch`
blocks are skipped, as nested functions are in ESLint.

## Rule differences

| Rule   | Difference                                                                                                                                                     |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERV001 | `catch (OperationCanceledException) { }` is reported like any other; list types that may be empty in `allowed_types`.                                          |
| ERV003 | Broad types are `Exception` and `SystemException` (and a bare `catch`). A `when` filter, a type pattern (`ex is IOException`) or a `throw` tells errors apart. |
| ERV004 | The cause is the caught exception passed to the constructor (it becomes `InnerException`). `throw ex;` is reported: it resets the stack trace.                 |
| ERV005 | Logging APIs take the exception as a separate argument before the message template: it must come before the first string argument, or be named `exception:`.   |
| ERV006 | Generic types are `Exception`, `SystemException` and `ApplicationException`. An implicit `new(...)` is not reported (its type is not in the syntax).           |
| ERV007 | Reported receivers are `Console`, `Debug` and `Trace`.                                                                                                         |

## Settings

`.globalconfig` keys: `error_visibility.loggers`, `error_visibility.log_methods` and
`error_visibility.rules.<rule-name>.<option>`, each a comma-separated list. An unknown key under
`error_visibility.` is reported as `ERV000`.
