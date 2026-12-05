# expect: ERV003
"""A bug in charge_card (a TypeError) is logged as a payment failure and the order stays unpaid."""

import logging

logger = logging.getLogger(__name__)


def charge_card(order_id: str) -> str:
    return order_id


def pay(order_id: str) -> str | None:
    try:
        return charge_card(order_id)
    except Exception:
        logger.exception("payment failed")
        return None
