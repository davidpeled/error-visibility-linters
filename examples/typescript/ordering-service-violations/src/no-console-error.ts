// expect: error-visibility/no-console-error
declare function chargeCard(orderId: string): Promise<string>;

// The error goes to stderr: no level, no request id, and the log pipeline does not collect it.
export async function pay(orderId: string): Promise<string> {
  try {
    return await chargeCard(orderId);
  } catch (error) {
    console.error("payment failed", error);
    throw error;
  }
}
