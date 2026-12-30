# Error tree page

The page `erv-tree` writes. One source for the three languages; user docs are in
[`docs/error-tree`](../../docs/error-tree/README.md).

| File                | What                                                                            |
| ------------------- | ------------------------------------------------------------------------------- |
| `model.js`          | Pure functions: graph to trees, an error's way up, the layout, the editor links |
| `model.test.js`     | Its tests (`node --test`)                                                       |
| `view.js`           | Drawing, player, sidebar                                                        |
| `style.css`         | Colors and motion of the CS learning site                                       |
| `template.src.html` | The shell                                                                       |

`npm run build:error-tree` inlines them into one file and writes a copy into each package. Never edit the copies;
the `workspace:error-tree` target fails when one is stale.

The page makes no request, and text from the graph only goes in as `textContent`.

## Graph

`erv-tree --json` prints it in every language. Lines and columns start at 1.

```jsonc
{
  "version": 1,
  "language": "typescript", // python, csharp
  "name": "ordering-service",
  "functions": [
    {
      "id": "src/order.ts#Order.pay", // "file#name", "@line" added to a repeated name
      "name": "Order.pay",
      "file": "src/order.ts",
      "line": 12,
      "col": 3,
      "endLine": 30,
      "entry": false, // code that runs by itself: a module, top-level statements
      "calls": [
        { "line": 14, "col": 5, "text": "charge", "to": ["src/pay.ts#charge"], "guards": [0] }, // "why" when from the notes
      ],
      "raises": [
        {
          "line": 20,
          "col": 7,
          "error": "PaymentFailedError",
          "text": "throw new ...",
          "guards": [],
          "in": [0, 0],
        }, // [try, catch] it is thrown from, or null
      ],
      "tries": [
        {
          "line": 13,
          "catches": [
            {
              "line": 17,
              "types": ["TimeoutError"],
              "logs": [18],
              "rethrows": [19],
              "uses": true,
              "filter": false,
            },
          ],
        },
      ],
      "problems": [{ "line": 17, "rule": "no-broad-catch", "message": "..." }],
    },
  ],
  "errors": { "PaymentFailedError": { "bases": ["AppError"] } },
  "unresolved": [
    { "from": "src/order.ts#Order.pay", "line": 22, "text": "next", "candidates": [] },
  ],
}
```

`guards` are indexes into `tries`, innermost first: the handlers an error at that place meets. No `types` means
the handler catches everything.

The page also gets `root` (the folder of the links), `ide`, `animation`, `focus` (`--error`) and `notes`.

## Notes

Written by a person or an AI assistant, checked against the graph: an unknown key, function, error or call is
refused.

| Key         | What                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `title`     | Heading of the page                                                                            |
| `summary`   | A sentence or two under it                                                                     |
| `functions` | Function id to text, shown when the function is selected                                       |
| `errors`    | Error name to text                                                                             |
| `links`     | `{ from, line, to, why }`: what a call the parser could not follow runs                        |
| `cuts`      | The same shape: a call errors do not travel through, such as one that only registers a handler |
