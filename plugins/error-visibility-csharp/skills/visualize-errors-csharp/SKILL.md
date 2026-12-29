---
name: visualize-errors-csharp
description: Draw how errors travel through a C# project as an animated call tree on one HTML page, where every node opens the file, function or line in the editor. Use when the user asks to visualize an error or exception, see its call stack or call tree, find who throws, catches, logs or swallows it, or understand a stack trace in C# code.
argument-hint: "[error name | stack trace | empty for every error]"
---

# Visualize errors in a C# project

`erv-tree` reads the project's syntax and finds every throw, every call that leads to it and the `catch` clauses it meets.
You add what a parser cannot know: the calls it could not follow, and what each step means in this project. The
result is one self-contained HTML page. Everything the page says about the code comes from the parser or from
code you have read; never add a call you did not see.

Page, graph and notes formats: https://github.com/davidpeled/error-visibility-linters/tree/main/docs/error-tree

## 1. Choose the error and the reader's editor

- The user named an error: use it (`--error PaymentFailedException`). They pasted a stack trace: use its error type, and
  keep the frames, they are proof for step 3. They named neither: draw every error, without `--error`.
- **Editor** (`--ide`): `vscode`, `vscode-insiders`, `cursor`, `windsurf`, `zed`, `idea`, `webstorm`, `pycharm`
  or `rider`. Take the one the session runs in or the project's settings folder shows (`.vscode/`, `.idea/` is a
  JetBrains IDE, here `rider`). When nothing tells, leave the default; the page has a picker.
- **Folder** (`--link-root`): the links hold absolute paths. If you work in a container or another checkout, pass
  the project's folder on the user's machine. If you don't know it, say so; the page can change it too.

## 2. Read the graph

`dnx ErrorVisibility.Tree --yes --` (.NET 10 SDK) downloads it for one run. On the .NET 8 or 9 SDK run `dotnet
tool install --global ErrorVisibility.Tree` once, then `erv-tree`. The project does not have to build.
`erv-tree` is newer than version 0.1.0 of the package. If the command is not found, run it from the repository:

```sh
git clone --depth 1 https://github.com/davidpeled/error-visibility-linters /tmp/error-visibility-linters
dotnet run -c Release --project /tmp/error-visibility-linters/packages/csharp-analyzers/src/ErrorVisibility.Tree -- --version
```

Write the graph of the source folders (tests are skipped unless you pass them):

```sh
dnx ErrorVisibility.Tree --yes -- src/ --root . --json > /tmp/error-graph.json
```

Do this first run without `--error`: with it, a function whose call was not followed is missing altogether. In
the graph, `functions` have `calls`, `raises`, `tries` and linter `problems`; a function's `id` is
`file#name`, such as `Domain/OrderService.cs#OrderService.PayAsync` (`<top level>` for top-level statements).

## 3. Close the gaps

`unresolved` lists the calls the parser could not follow, with `candidates` of the same name. Typical ones:
a delegate (`next(context)` in middleware), a minimal API or controller the framework calls, a
MediatR-style dispatcher, a value from an untyped `var`. For each one that can lead to the chosen error:

1. Read the code around the call, and where the value comes from.
2. If you are sure what runs, add it to `links`. Stack trace frames that show the two functions one above the
   other are enough.
3. If you are not sure, leave it. The page lists it as not followed, which is true.

Then check the calls the parser did follow on the way to the error. It follows a call to every implementation of
an interface; if this code can only reach one, put the others in `cuts`. Also cut a call that only registers
something to run later, when errors of it do not come back to the caller.

## 4. Write the notes

`error-tree.notes.json`, every key optional:

```json
{
  "title": "How a failed payment travels",
  "summary": "One or two sentences: where it starts, where it ends, whether anybody finds out.",
  "functions": {
    "Domain/OrderService.cs#OrderService.PayAsync": "What this step does to the error, and why."
  },
  "errors": { "PaymentFailedException": "What it means, and what the user of the system sees." },
  "links": [
    {
      "from": "<function id>",
      "line": 12,
      "to": "<function id>",
      "why": "What you read that proves it."
    }
  ],
  "cuts": [
    {
      "from": "<function id>",
      "line": 30,
      "to": "<function id>",
      "why": "Why errors do not travel here."
    }
  ]
}
```

- `line` is the line of the call in the graph. Notes that do not fit the code are refused with the reason: fix
  the note, do not drop it silently.
- Write one or two plain sentences per function, only for the functions on the way of an error. Say what the code
  does not show at a glance: which handler decides, what is lost, what the caller sees.
- Do not repeat the code, and never copy secrets, tokens or customer data into the notes.

## 5. Draw the page

```sh
dnx ErrorVisibility.Tree --yes -- src/ --root . --notes error-tree.notes.json --out error-tree.html --ide vscode
```

Add `--error PaymentFailedException` for one error, `--link-root` from step 1, and `--no-animation` when the user wants a still
picture (the page also has a switch, and follows the system's reduced motion setting). Keep the two files out of
version control unless the user wants them there; the page holds paths and lines of the project.

## 6. Report

Open the page if you can, or give its path: it opens in any browser, offline. In the chat, answer the
question in a few sentences: where the error is thrown, who catches it, and what happens to it, with
`path:line`. Then name what the page marks as **dropped** (caught, and nobody finds out) or **uncaught**, the
calls you linked or cut, and those still not followed. Do not change the project's code unless asked.
