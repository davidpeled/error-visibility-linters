# Examples

Examples are grouped by language. Each language folder has its own README.

| Folder                      | What                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| [`typescript/`](typescript) | Ordering service that passes every `eslint-plugin-error-visibility` rule, plus one violation per rule |
| [`python/`](python)         | The same service in Python, passing every `flake8-error-visibility` rule, plus one violation per rule |
| [`csharp/`](csharp)         | The same service in C#, passing every `ErrorVisibility.Analyzers` rule, plus one violation per rule   |

Each `ordering-service` also has an `error-tree.notes.json`, the notes an AI assistant wrote for its
[error tree](../docs/error-tree/README.md). From the repository root, for example:

```sh
npx erv-tree examples/typescript/ordering-service --root examples/typescript/ordering-service \
  --notes examples/typescript/ordering-service/error-tree.notes.json
```
