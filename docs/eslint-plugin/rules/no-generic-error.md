# error-visibility/no-generic-error

Disallow throwing the generic `Error`; throw an error type that names the failure.

Recommended severity: **warn**.

## Rule details

A `new Error("...")` can only be told apart by its message. Dashboards group by message text, alerts match
on substrings, and `catch` blocks end up parsing strings. An error class (`OrderNotFoundError`) or a stable
`code` names the failure once, so logs can be grouped and handlers can tell errors apart with `instanceof`
(see [`no-broad-catch`](no-broad-catch.md)).

`throw new Error(...)` and `throw Error(...)` are reported. Creating an `Error` without throwing it, extending
it and calling a factory are not.

Examples of **incorrect** code:

```ts
throw new Error(`order ${id} not found`);
```

Examples of **correct** code:

```ts
export class OrderNotFoundError extends Error {
  readonly code = "ORDER_NOT_FOUND";
}

throw new OrderNotFoundError(`order ${id} not found`);
```

## Options

```js
"error-visibility/no-generic-error": ["warn", { genericErrors: ["Error", "TypeError"] }]
```

- `genericErrors` (default `["Error"]`): constructors that are too generic to throw.
