# Examples

| Folder                                                        | What                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [`ordering-service/`](ordering-service)                       | A small HTTP service for orders whose error handling passes every rule of `ErrorVisibility.Analyzers`.                         |
| [`ordering-service-violations/`](ordering-service-violations) | One file per rule that breaks it on purpose, each starting with `// expect: ERV00N`, plus the clean file they need to compile. |

Both are test fixtures: `packages/csharp-analyzers/tests/ErrorVisibility.Analyzers.Tests/ExamplesTests.cs`
analyzes the service and expects zero problems, and analyzes the violations project and expects exactly the codes
named in each file's `expect` comment and nothing from the other files. CI also builds the service with the
analyzer attached and every rule set to error (its `.globalconfig`).

## The ordering service

The same service as the [TypeScript](../typescript) and [Python](../python) examples, as an ASP.NET Core minimal
API with no NuGet packages and `ILogger<T>` for logging.

```
Errors/AppException.cs                  AppException with a stable code and HTTP status, one subclass per failure
Infrastructure/AppConfig.cs             invalid configuration -> ConfigException with the inner exception
Infrastructure/PaymentClient.cs         network and HTTP failures -> PaymentFailedException with the inner exception
Domain/OrderRepository.cs               OrderNotFoundException
Domain/OrderService.cs                  handles the declined-card case, rethrows the rest
Http/ErrorHandlerMiddleware.cs          the last-resort handler: known exceptions -> status, the rest logged and 500
Http/OrderEndpoints.cs                  routes
Program.cs
```

Run it with the .NET 10 SDK:

```sh
cd examples/csharp/ordering-service
dotnet run
curl -X POST localhost:3000/orders/o1 -H 'content-type: application/json' -d '{"amountCents":500}'
```

`dotnet build` analyzes it: the project references the analyzer from source, as a `PackageReference` would.
