/**
 * Base class of every error the service throws on purpose. The `code` is stable, so logs, alerts and
 * HTTP responses can name the failure without parsing the message.
 */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super("VALIDATION_FAILED", message, 400, options);
  }
}

export class OrderNotFoundError extends AppError {
  constructor(orderId: string) {
    super("ORDER_NOT_FOUND", `Order ${orderId} does not exist`, 404);
  }
}

export class PaymentFailedError extends AppError {
  constructor(orderId: string, options?: ErrorOptions) {
    super("PAYMENT_FAILED", `Payment for order ${orderId} failed`, 502, options);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super("CONFIG_INVALID", message, 500, options);
  }
}
