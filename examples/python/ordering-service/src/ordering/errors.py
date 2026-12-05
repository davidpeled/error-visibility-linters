"""Every error the service raises on purpose. The `code` is stable, so logs and responses can name it."""

from __future__ import annotations


class AppError(Exception):
    code = "APP_ERROR"
    status = 500


class ValidationError(AppError):
    code = "VALIDATION_FAILED"
    status = 400


class OrderNotFoundError(AppError):
    code = "ORDER_NOT_FOUND"
    status = 404

    def __init__(self, order_id: str) -> None:
        super().__init__(f"Order {order_id} does not exist")


class PaymentFailedError(AppError):
    code = "PAYMENT_FAILED"
    status = 502

    def __init__(self, order_id: str) -> None:
        super().__init__(f"Payment for order {order_id} failed")


class ConfigError(AppError):
    code = "CONFIG_INVALID"
