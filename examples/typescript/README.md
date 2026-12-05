# Examples

| Folder                                                        | What                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [`ordering-service/`](ordering-service)                       | A small HTTP service for orders whose error handling passes every rule of `eslint-plugin-error-visibility`. |
| [`ordering-service-violations/`](ordering-service-violations) | One file per rule that breaks it on purpose. Each file starts with `// expect: error-visibility/<rule>`.    |

Both are test fixtures: `packages/eslint-plugin/tests/examples.test.ts` lints the service and expects zero
problems, and lints each violation file and expects exactly the rules named in its `expect` comment.
`npm run typecheck` also type-checks the service.

## The ordering service

```
src/
  errors/app.error.ts                 AppError with a stable code and HTTP status, and one subclass per failure
  infrastructure/logger.ts            a JSON logger that serializes the error with its stack and cause chain
  infrastructure/config.ts            invalid configuration -> ConfigError with the parser's error as cause
  infrastructure/payment.client.ts    network and HTTP failures -> PaymentFailedError with a cause
  domain/order.repository.ts          OrderNotFoundError
  domain/order.service.ts             handles the declined-card case, rethrows the rest
  http/request.parser.ts              malformed JSON -> ValidationError with a cause
  http/order.server.ts                the last-resort handler: known errors -> status, the rest logged and 500
  main.ts
```

What to look at: every `catch` either handles one specific error (`instanceof`), or wraps it with
`{ cause: error }`, or logs it as an object and answers with a 500. There is exactly one broad handler, at the
top of the request.

Run it with Node 22.18+ (type stripping): `node examples/typescript/ordering-service/src/main.ts`, then
`curl -X POST localhost:3000/orders/o1 -d '{"amountCents":500}'` and `curl -X POST localhost:3000/orders/o1/pay`
(the payment call fails unless something listens on `PAYMENT_URL`, which shows the error path).
