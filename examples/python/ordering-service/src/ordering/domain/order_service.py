"""Places and pays orders."""

from __future__ import annotations

import logging

from ordering.domain.order_repository import Order, OrderRepository
from ordering.errors import PaymentFailedError, ValidationError
from ordering.infrastructure.payment_client import PaymentClient

logger = logging.getLogger(__name__)


class OrderService:
    def __init__(self, orders: OrderRepository, payments: PaymentClient) -> None:
        self._orders = orders
        self._payments = payments

    def place(self, order_id: str, amount_cents: int) -> Order:
        if amount_cents <= 0:
            raise ValidationError(f"amountCents must be positive, got {amount_cents}")
        order = Order(id=order_id, amount_cents=amount_cents)
        self._orders.save(order)
        return order

    def pay(self, order_id: str) -> Order:
        """A failed payment is logged here with the order id, then re-raised for the caller."""
        order = self._orders.get(order_id)
        try:
            order.charge_id = self._payments.charge(order.id, order.amount_cents)
        except PaymentFailedError:
            logger.warning("payment failed", exc_info=True, extra={"fields": {"orderId": order_id}})
            raise
        order.status = "paid"
        return order
