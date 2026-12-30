# Error trees

`erv-tree` draws how errors travel through a project: a call tree on one HTML page, from the code that runs
first down to every `throw`. Play an error to watch it go up, handler by handler, until somebody deals with it, or
nobody does. Every node opens its file, function or line in your editor.

![A failed payment in the TypeScript example service](typescript.png)

The tool ships with each linter and works the same way in each language:

| Language   | Comes with                       | Run it                                                           |
| ---------- | -------------------------------- | ---------------------------------------------------------------- |
| TypeScript | `eslint-plugin-error-visibility` | `npx erv-tree src`                                               |
| Python     | `flake8-error-visibility`        | `erv-tree src`                                                   |
| C#         | `ErrorVisibility.Tree` (a tool)  | `dnx ErrorVisibility.Tree src`, or `dotnet tool install` it once |

One step of the animation, with the error on its way through `OrderService.pay` (the page follows your system's light or
dark theme):

![The error on its way up, in the dark theme](animation.png)

The whole tree shows every error at once:

![Every error of the example service in one tree](whole-tree.png)

## With an AI assistant

The parser finds the calls, and an assistant adds what a parser cannot know: what runs behind a callback or a
container, and what each step means. Each [plugin](../../README.md#ai-assistant-plugins) has a skill for it. Ask
"show me how PaymentFailedError travels", paste a stack trace, or run it:

```
/error-visibility-eslint:visualize-errors-eslint PaymentFailedError
/error-visibility-python:visualize-errors-python PaymentFailedError
/error-visibility-csharp:visualize-errors-csharp PaymentFailedException
```

The skill runs `erv-tree --json`, reads the code around the calls the parser could not follow, writes a small notes
file and draws the page with it. The tool checks the notes against the code and refuses a function or a call that
does not exist. The [notes format](../../tools/error-tree/README.md#notes) is plain JSON, so you can write one by
hand too: the examples each have one ([TypeScript](../../examples/typescript/ordering-service/error-tree.notes.json),
[Python](../../examples/python/ordering-service/error-tree.notes.json),
[C#](../../examples/csharp/ordering-service/error-tree.notes.json)).

## Options

| Option            | What                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `--error NAME`    | Only the calls that can end in this error                                                                          |
| `--notes FILE`    | JSON with texts and links                                                                                          |
| `--json`          | Print the graph instead of the page                                                                                |
| `--out FILE`      | The page to write (default `error-tree.html`)                                                                      |
| `--ide NAME`      | `vscode`, `vscode-insiders`, `cursor`, `windsurf`, `zed`, `idea`, `webstorm`, `pycharm`, `rider`                   |
| `--root DIR`      | Project folder (default: the current one)                                                                          |
| `--link-root DIR` | Project folder on the reader's machine, when the page is made somewhere else (a container, CI)                     |
| `--no-animation`  | Start with the animation off. The page has the same switch, and starts still when your system asks for less motion |

## Reading the page

- **Yellow** is the way of the calls, **red** is the error on its way up, **green** is the handler that deals with it. A
  dashed line is a call from the notes.
- **Play** follows one error step by step; the arrow keys and Space work too. With **Animation** off there is no
  player: the page shows the whole path at once, with the same steps as a list.
- In the sidebar an error is **handled**, **uncaught** (it leaves the program) or **dropped** (a handler takes it, and
  nobody finds out).
- Functions with a linter problem show it, with the rule's code.
- The links are `vscode://file/...` and the like, so the editor has to be installed on the machine that shows the
  page. Your browser asks once whether to open them. The editor and the project folder can be changed on the page.
  Every node also has a button that copies `path:line`, for editors without such links (Visual Studio).
- The page makes no network request and needs no server. It holds file paths and lines of your code: share it like you
  share the code.

## Limits

The tool reads syntax, like the linters: no build, no type checker. It follows a call when the code says what it
runs (an import, a declared type, `new`, a return type), and lists every other call that may lead somewhere
under "calls the parser could not follow" instead of guessing. It only knows errors your code throws, not those a
library throws. A call through an interface leads to every class that implements it. Test files are skipped unless you
pass them.
