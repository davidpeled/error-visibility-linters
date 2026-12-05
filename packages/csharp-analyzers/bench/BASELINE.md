# Rule performance baseline (2026-12-05, 7 rules)

.NET 10.0.15 in a Linux container, 7 timed runs per case, medians. Rule time is the analyzer's execution time as
Roslyn reports it (`logAnalyzerExecutionTime`): settings, finding the `catch` clauses and all seven rules, on a
fresh compilation each run. Parsing and compilation set-up are not counted, as the compiler does them for every
analyzer. Generated files are 80 lines, the same as the ESLint and Python benchmarks' generated cases, and about
half of every file is error handling (`try`/`catch` with logging and wrapping). Re-run with
`dotnet run -c Release --project bench/ErrorVisibility.Analyzers.Bench -- --files <n>` and compare.

| Case                            | Files |  Lines | Rules ms / file | Rules ms / 1k lines |
| ------------------------------- | ----: | -----: | --------------: | ------------------: |
| generated 100 files x 80 lines  |   100 |   8000 |           0.379 |                4.74 |
| generated 1000 files x 80 lines |  1000 |  80000 |           0.087 |                1.09 |
| generated 5000 files x 80 lines |  5000 | 400000 |           0.095 |                1.19 |

CI (`csharp-bench` in `.github/workflows/ci.yml`) runs the 1000-file case and fails above 5 ms per 1,000 lines,
the same budget as the other plugins.

The rules read syntax only (a syntax tree action, no semantic model), so nothing is bound. The 100-file case costs
more per line because of the fixed start-up cost (JIT and the first settings load), paid once per build.
