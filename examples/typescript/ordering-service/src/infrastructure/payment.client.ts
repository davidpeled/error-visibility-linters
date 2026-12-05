import { PaymentFailedError } from "../errors/app.error.ts";

export interface PaymentClient {
  charge(orderId: string, amountCents: number): Promise<string>;
}

/** Charges orders through the payment provider's HTTP API. */
export function createPaymentClient(baseUrl: string): PaymentClient {
  return {
    async charge(orderId, amountCents) {
      const response = await fetch(new URL("/charges", baseUrl), {
        method: "POST",
        body: JSON.stringify({ orderId, amountCents }),
      }).catch((error: unknown) => {
        throw new PaymentFailedError(orderId, { cause: error });
      });
      if (!response.ok) {
        throw new PaymentFailedError(orderId, {
          cause: new Error(`payment provider answered ${response.status}`),
        });
      }
      const body = (await response.json()) as { chargeId: string };
      return body.chargeId;
    },
  };
}
