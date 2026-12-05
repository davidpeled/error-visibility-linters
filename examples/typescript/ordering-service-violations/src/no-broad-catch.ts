// expect: error-visibility/no-broad-catch
declare const logger: { error(message: string, error: unknown): void };
declare function chargeCard(orderId: string): Promise<string>;

// A bug in chargeCard (a TypeError) is logged as a payment failure and the order is marked unpaid.
export async function pay(orderId: string): Promise<string | null> {
  try {
    return await chargeCard(orderId);
  } catch (error) {
    logger.error("payment failed", error);
    return null;
  }
}
