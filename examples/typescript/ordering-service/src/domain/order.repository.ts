import { OrderNotFoundError } from "../errors/app.error.ts";

export interface Order {
  id: string;
  amountCents: number;
  status: "pending" | "paid";
  chargeId?: string;
}

/** In-memory orders. A missing order is an `OrderNotFoundError`, never `undefined`. */
export class OrderRepository {
  readonly #orders = new Map<string, Order>();

  save(order: Order): void {
    this.#orders.set(order.id, order);
  }

  get(id: string): Order {
    const order = this.#orders.get(id);
    if (!order) throw new OrderNotFoundError(id);
    return order;
  }
}
