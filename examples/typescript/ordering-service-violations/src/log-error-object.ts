// expect: error-visibility/log-error-object
declare const logger: { error(message: string, ...fields: unknown[]): void };
declare function chargeCard(orderId: string): Promise<string>;

// The log line says "payment failed: timeout" but has no stack and no cause to find where.
export async function pay(orderId: string): Promise<string> {
  try {
    return await chargeCard(orderId);
  } catch (error) {
    logger.error(`payment failed: ${(error as Error).message}`);
    throw error;
  }
}
