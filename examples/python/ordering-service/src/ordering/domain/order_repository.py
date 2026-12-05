"""In-memory orders. A missing order is an `OrderNotFoundError`, never `None`."""

from __future__ import annotations

from dataclasses import dataclass

from ordering.errors import OrderNotFoundError


@dataclass
class Order:
    id: str
    amount_cents: int
    status: str = "pending"
    charge_id: str | None = None


class OrderRepository:
    def __init__(self) -> None:
        self._orders: dict[str, Order] = {}

    def save(self, order: Order) -> None:
        self._orders[order.id] = order

    def get(self, order_id: str) -> Order:
        try:
            return self._orders[order_id]
        except KeyError as error:
            raise OrderNotFoundError(order_id) from error
