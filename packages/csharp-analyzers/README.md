# ErrorVisibility.Analyzers

[![NuGet](https://img.shields.io/nuget/v/ErrorVisibility.Analyzers)](https://www.nuget.org/packages/ErrorVisibility.Analyzers)
[![CI](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davidpeled/error-visibility-linters/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/davidpeled/error-visibility-linters/blob/main/LICENSE)

Roslyn analyzers that keep exceptions visible in C#: no empty or swallowing `catch` blocks, inner exceptions
kept, exceptions logged as exceptions (with their stack trace), and exception types that name the failure.

The C# counterpart of [`eslint-plugin-error-visibility`](https://github.com/davidpeled/error-visibility-linters/tree/main/packages/eslint-plugin) and
[`flake8-error-visibility`](https://github.com/davidpeled/error-visibility-linters/tree/main/packages/python-plugin), with the same rules and codes.

> **Pre-1.0.** Until 1.0, a minor version may change what a rule reports or rename a setting (the
> [changelog](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/csharp-analyzers/CHANGELOG.md) says so); a patch version only fixes bugs. Rule names and codes stay the same.

## Install

```sh
dotnet add package ErrorVisibility.Analyzers
```

The package is a development dependency: it runs inside the compiler and adds nothing to your output. It works in
`dotnet build`, Visual Studio, Rider and VS Code with C# Dev Kit, on the .NET 8 SDK (Roslyn 4.8) or newer. The
rules read syntax only, so they cost little build time.

Step-by-step adoption guide for an existing codebase:
[docs/csharp-analyzers/getting-started.md](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/getting-started.md).
A complete service that passes every rule:
[examples/csharp/ordering-service](https://github.com/davidpeled/error-visibility-linters/tree/main/examples/csharp/ordering-service).

## Rules

| Code   | Rule                                                                                                                                       | What it checks                                                                              | Default severity |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ---------------- |
| ERV001 | [no-empty-catch](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/no-empty-catch.md)           | `catch` blocks run some code                                                                | Warning          |
| ERV002 | [no-swallowed-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/no-swallowed-error.md)   | `catch` blocks use the exception or throw                                                   | Warning          |
| ERV003 | [no-broad-catch](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/no-broad-catch.md)           | `catch (Exception)` has a `when` filter, checks the type or rethrows                        | Info             |
| ERV004 | [require-error-cause](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/require-error-cause.md) | A new exception thrown in a `catch` keeps the caught one as inner exception; no `throw ex;` | Warning          |
| ERV005 | [log-error-object](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/log-error-object.md)       | Logging a caught exception passes it as the exception argument, not as text                 | Warning          |
| ERV006 | [no-generic-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/no-generic-error.md)       | No `throw new Exception(...)`: throw a type that names the failure                          | Info             |
| ERV007 | [no-console-error](https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/no-console-error.md)       | `catch` blocks report through the logger, not `Console`, `Debug` or `Trace`                 | Info             |

`ERV000` is reported at the top of each file when an `error_visibility.*` setting cannot be used.

Warnings show in `dotnet build` (and fail it under `<TreatWarningsAsErrors>`); Info shows in the IDE only, until
you raise it with `dotnet_diagnostic.ERV003.severity = warning`.

## Settings

Every key is optional. Put them in a `.globalconfig` file next to the project (or in any folder above it):

```ini
is_global = true

error_visibility.loggers = logger, log                 # names of logger objects (last name, without case or leading _)
error_visibility.log_methods = LogError, LogWarning, Error, Warning   # replaces the default list

error_visibility.rules.no-empty-catch.allowed_types = OperationCanceledException
error_visibility.rules.no-broad-catch.broad_types = Exception, SystemException

dotnet_diagnostic.ERV003.severity = warning           # the usual Roslyn severity keys
```

Each rule's options are listed on its doc page. Suppress one problem with `#pragma warning disable ERV003` or
`[SuppressMessage("ErrorVisibility", "ERV003")]`.

## Error tree

![How a failed payment travels through the example service](https://github.com/davidpeled/error-visibility-linters/raw/main/docs/error-tree/csharp.png)

```sh
dnx ErrorVisibility.Tree src --error PaymentFailedException   # .NET 10 SDK; writes error-tree.html
dotnet tool install --global ErrorVisibility.Tree             # .NET 8 or 9 SDK, then: erv-tree src
```

Draws how errors travel through the project, as a call tree on one HTML page: play an error to watch it go up to its
handler, and click a node to open the file, function or line in your editor. It is a
separate package, because an analyzer package cannot hold a command. The
[docs](https://github.com/davidpeled/error-visibility-linters/tree/main/docs/error-tree) have the options, and an AI assistant skill that also follows the calls a
parser cannot.

## License

MIT. See [LICENSE](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/csharp-analyzers/LICENSE) and [NOTICE](https://github.com/davidpeled/error-visibility-linters/blob/main/packages/csharp-analyzers/NOTICE).
