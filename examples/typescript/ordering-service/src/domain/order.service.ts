import { PaymentFailedError, ValidationError } from "../errors/app.error.ts";
import type { Logger } from "../infrastructure/logger.ts";
import type { PaymentClient } from "../infrastructure/payment.client.ts";
import type { Order, OrderRepository } from "./order.repository.ts";

export class OrderService {
  readonly #orders: OrderRepository;
  readonly #payments: PaymentClient;
  readonly #logger: Logger;

  constructor(orders: OrderRepository, payments: PaymentClient, logger: Logger) {
    this.#orders = orders;
    this.#payments = payments;
    this.#logger = logger;
  }

  place(id: string, amountCents: number): Order {
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      throw new ValidationError(`amountCents must be a positive integer, got ${amountCents}`);
    }
    const order: Order = { id, amountCents, status: "pending" };
    this.#orders.save(order);
    return order;
  }

  /** Pays an order. A failed payment is logged here with the order id, then rethrown for the caller. */
  async pay(id: string): Promise<Order> {
    const order = this.#orders.get(id);
    try {
      order.chargeId = await this.#payments.charge(order.id, order.amountCents);
      order.status = "paid";
      return order;
    } catch (error) {
      if (error instanceof PaymentFailedError) {
        this.#logger.warn("payment failed", error, { orderId: id });
      }
      throw error;
    }
  }
}
