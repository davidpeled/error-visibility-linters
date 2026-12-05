# Examples

| Folder                                                        | What                                                                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [`ordering-service/`](ordering-service)                       | A small HTTP service for orders whose error handling passes every rule of `flake8-error-visibility`. |
| [`ordering-service-violations/`](ordering-service-violations) | One file per rule that breaks it on purpose. Each file starts with `# expect: ERV00N`.               |

Both are test fixtures: `packages/python-plugin/tests/test_examples.py` lints the service and expects zero
problems, and lints each violation file and expects exactly the codes named in its `expect` comment.

## The ordering service

The same service as the [TypeScript example](../typescript), with no third-party dependencies.

```
src/ordering/
  errors.py                             AppError with a stable code and HTTP status, one subclass per failure
  infrastructure/logging_setup.py       JSON log lines with the traceback
  infrastructure/config.py              invalid configuration -> ConfigError ... from error
  infrastructure/payment_client.py      network and HTTP failures -> PaymentFailedError ... from error
  domain/order_repository.py            OrderNotFoundError
  domain/order_service.py               handles the declined-card case, re-raises the rest
  http/request_parser.py                malformed JSON -> ValidationError ... from error
  http/order_server.py                  the last-resort handler (marked `# noqa: ERV003`): logger.exception, 500
  __main__.py
```

Run it with Python 3.11+:

```sh
cd examples/python/ordering-service
PYTHONPATH=src python -m ordering
curl -X POST localhost:3000/orders/o1 -d '{"amountCents":500}'
```

Lint it: `erv-lint examples/python/ordering-service` (or `flake8 --select ERV` from that folder).
