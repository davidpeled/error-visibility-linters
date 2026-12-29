# flake8-error-visibility

## Unreleased

### Minor Changes

- `erv-tree`: draws how exceptions travel through a project, as a call tree on one HTML page where every node opens the file, function or line in your editor, with an optional animation. `--json` prints the same graph for an AI assistant, whose notes (`--notes`) add texts and the calls a parser cannot follow.

## 0.1.0

### Minor Changes

- First release: the seven rules of `eslint-plugin-error-visibility` for Python, with the same names and the codes `ERV001` to `ERV007`: `no-empty-catch`, `no-swallowed-error` (also `contextlib.suppress`), `no-broad-catch`, `require-error-cause` (`raise ... from`), `log-error-object` (`logger.exception` or `exc_info`), `no-generic-error` and `no-console-error`.
- A flake8 plugin (`pip install "flake8-error-visibility[flake8]"`) and a standalone `erv-lint` CLI, both configured through `[tool.error-visibility]` in `pyproject.toml`.
