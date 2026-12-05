import { OrderRepository } from "./domain/order.repository.ts";
import { OrderService } from "./domain/order.service.ts";
import { createOrderServer } from "./http/order.server.ts";
import { loadConfig } from "./infrastructure/config.ts";
import { createLogger } from "./infrastructure/logger.ts";
import { createPaymentClient } from "./infrastructure/payment.client.ts";

const logger = createLogger((line) => process.stdout.write(`${line}\n`));

process.on("uncaughtException", (error) => {
  logger.error("uncaught exception", error);
  process.exit(1);
});

const config = loadConfig(process.env);
const orders = new OrderService(
  new OrderRepository(),
  createPaymentClient(config.paymentUrl),
  logger,
);
createOrderServer(orders, logger).listen(config.port, () => {
  logger.info("listening", { port: config.port });
});
