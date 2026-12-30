# eslint-plugin-error-visibility

## 0.2.0

### Minor Changes

- f541911: `erv-tree`: draws how errors travel through a project, as a call tree on one HTML page where every node opens the file, function or line in your editor, with an optional animation. `--json` prints the same graph for an AI assistant, whose notes (`--notes`) add texts and the calls a parser cannot follow. `@typescript-eslint/parser` is now a dependency, for this command.

## 0.1.3

### Patch Changes

- 508151a: Raise the `@typescript-eslint/utils` dependency to `^8.77.0`.

## 0.1.2

### Patch Changes

- 21a980d: Bump `@typescript-eslint/utils` to ^8.76.0, and test against ESLint ^10.17.0.

## 0.1.1

### Patch Changes

- bdae4e8: Bump `@typescript-eslint/utils` to ^8.75.0.

## 0.1.0

### Minor Changes

- First release: seven rules that keep errors visible, in the `recommended` preset: `no-empty-catch`, `no-swallowed-error`, `require-error-cause` and `log-error-object` at `error`, `no-broad-catch`, `no-generic-error` and `no-console-error` at `warn`. Loggers and log methods are configured through `settings.errorVisibility`.
