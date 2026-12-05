// expect: error-visibility/require-error-cause
declare function chargeCard(orderId: string): Promise<string>;

class PaymentFailedError extends Error {}

// The provider's error (timeout? declined card?) is replaced by a message with no stack and no cause.
export async function pay(orderId: string): Promise<string> {
  try {
    return await chargeCard(orderId);
  } catch (error) {
    throw new PaymentFailedError(`payment failed for ${orderId}: ${String(error)}`);
  }
}
