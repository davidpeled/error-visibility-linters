# ErrorVisibility.Analyzers

## Unreleased

## 0.1.0

### Minor Changes

- First release: the seven rules of `eslint-plugin-error-visibility` and `flake8-error-visibility` for C#, as Roslyn analyzers with the same names and codes (`ERV001` to `ERV007`): `no-empty-catch`, `no-swallowed-error`, `no-broad-catch`, `require-error-cause` (also `throw ex;`), `log-error-object`, `no-generic-error` and `no-console-error`.
- Configured through `error_visibility.*` keys in `.globalconfig`; runs in `dotnet build`, Visual Studio, Rider and VS Code on the .NET 8 SDK (Roslyn 4.8) or newer. The rules read syntax only.
