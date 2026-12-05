# Adding error-visibility analyzers to a C# repository

This guide takes an existing .NET codebase from "no checks" to "error handling checked in CI" with
[`ErrorVisibility.Analyzers`](../../packages/csharp-analyzers). Every step leaves the build green, so you can
stop at any point and keep what you have.

You need the .NET 8 SDK or newer (Visual Studio 2022 17.8+, Rider or VS Code with C# Dev Kit for the editor).

## 1. Install

Add the package to each project, or once in a `Directory.Build.props` at the repository root:

```sh
dotnet add package ErrorVisibility.Analyzers
```

```xml
<!-- Directory.Build.props: every project gets the analyzers -->
<Project>
  <ItemGroup>
    <PackageReference Include="ErrorVisibility.Analyzers" Version="0.1.0" PrivateAssets="all" />
  </ItemGroup>
</Project>
```

The package is a development dependency: it runs in the compiler and adds nothing to your build output.

## 2. See where you stand

```sh
dotnet build
```

ERV001, ERV002, ERV004 and ERV005 are warnings; ERV003, ERV006 and ERV007 are suggestions (`info`), shown in the
editor but not in the build output. Each diagnostic links to its page under [rules/](rules).

## 3. Tell it about your logger

A call `<object>.<method>(...)` is a log call when the last name of `<object>` is a logger name (compared without
case and leading `_`) and `<method>` a log method. The defaults cover Microsoft.Extensions.Logging
(`_logger.LogError`), Serilog (`Log.Error`), NLog and log4net. If yours differs, add a `.globalconfig` next to the
solution:

```ini
is_global = true

error_visibility.loggers = logger, log, audit
error_visibility.log_methods = LogError, LogWarning, LogCritical, Error, Warning
```

Each list replaces the default. MSBuild picks up a `.globalconfig` in the project folder or any parent folder
automatically.

## 4. Set severities

Severities use the standard keys, in the same `.globalconfig` or in `.editorconfig`:

```ini
dotnet_diagnostic.ERV001.severity = error
dotnet_diagnostic.ERV002.severity = error
dotnet_diagnostic.ERV003.severity = warning
dotnet_diagnostic.ERV007.severity = none
```

Silence a single place with `#pragma warning disable ERV003` and a reason, or
`[SuppressMessage("ErrorVisibility", "ERV003", Justification = "...")]`. A last-resort handler (exception
middleware, the top of a background service loop) is the usual place for one.

## 5. Tune the rules

Rule options are comma-separated lists under `error_visibility.rules.<rule-name>.<option>`:

```ini
error_visibility.rules.no-swallowed-error.allowed_types = OperationCanceledException
error_visibility.rules.no-generic-error.generic_errors = Exception, SystemException, ApplicationException, InvalidOperationException
```

Each rule page lists its options. A key the analyzers do not know is reported as `ERV000` instead of being
ignored.

## 6. Run it in CI

The analyzers run as part of `dotnet build`, so CI needs nothing new. To fail the build on every warning:

```sh
dotnet build -warnaserror
```

See [`examples/csharp/ordering-service`](../../examples/csharp/ordering-service) for a service that passes every
rule.
