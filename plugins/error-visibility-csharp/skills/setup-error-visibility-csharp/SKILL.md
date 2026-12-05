---
name: setup-error-visibility-csharp
description: Add the ErrorVisibility.Analyzers NuGet package to a .NET solution, point it at the project's logger, and choose the diagnostic severity of the ERV rules. Use when the user wants analyzers against swallowed exceptions, lost inner exceptions and text-only exception logs in C#, or to change how strictly the ERV diagnostics fail the build.
argument-hint: "[recommended|strict|warn]"
---

# Set up the error visibility Roslyn analyzers

[`ErrorVisibility.Analyzers`](https://www.nuget.org/packages/ErrorVisibility.Analyzers) checks that exceptions
stay visible: no empty or swallowing `catch` blocks, inner exceptions kept (and no `throw ex;`), exceptions
passed to the logger as exceptions, the logger instead of `Console`, and exception types that name the failure.
It runs in `dotnet build` and the IDE. Full docs: https://github.com/davidpeled/error-visibility-linters/tree/main/packages/csharp-analyzers

## 1. Choose the level

If the user already named a level, use it. Otherwise ask once, and recommend **recommended**:

| Level                   | What happens                                                                                | When to pick it                           |
| ----------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `recommended` (default) | ERV001, 002, 004, 005 are errors (fail the build); ERV003, 006, 007 stay Info (IDE only).   | Most solutions.                           |
| `strict`                | Every ERV rule is an error.                                                                 | New code, or once the first set is clean. |
| `warn`                  | The package defaults: Warning and Info. Nothing fails unless `TreatWarningsAsErrors` is on. | Adopting the rules step by step.          |

## 2. Inspect the solution

- Which projects hold application code (skip test projects unless the user wants them checked).
- Whether `Directory.Packages.props` (central package management) or `Directory.Build.props` exists: add the
  package there for every project, or to each project file otherwise.
- Whether `TreatWarningsAsErrors` is on: then Warning-level ERV rules already fail the build.
- How the code logs: `ILogger<T>` (`_logger.LogError(ex, ...)`), Serilog (`Log.Error(ex, ...)`), NLog. Note
  logger field names that are not in the defaults below.

## 3. Install

```sh
dotnet add <project> package ErrorVisibility.Analyzers
```

Mark it `PrivateAssets="all"` if the tool did not (it is a development dependency).

## 4. Set the severity

In a `.globalconfig` at the solution root (create it with `is_global = true` if missing):

```ini
# recommended
dotnet_diagnostic.ERV001.severity = error
dotnet_diagnostic.ERV002.severity = error
dotnet_diagnostic.ERV004.severity = error
dotnet_diagnostic.ERV005.severity = error
# strict: also ERV003, ERV006, ERV007 = error
```

## 5. Point it at the logger

A log call is `<receiver>.<Method>(...)` where the receiver's last name is a logger. Defaults: `logger`, `log`
(any case, leading `_` ignored, so `_logger` and Serilog's `Log` count) and the Microsoft.Extensions.Logging,
Serilog and NLog methods. Add others in the same `.globalconfig`:

```ini
error_visibility.loggers = logger, log, telemetry
```

## 6. Build and report

Run `dotnet build`. Tell the user the level you set and where, how many ERV problems were found grouped by code,
and the settings you added. Do not fix the problems unless asked; suggest fixing ERV001 and ERV002 first, then
ERV004 and ERV005.
