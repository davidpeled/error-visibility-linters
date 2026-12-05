# expect: ERV005
"""The log line says "payment failed: timed out" but has no traceback to find where."""

import logging

logger = logging.getLogger(__name__)


def charge_card(order_id: str) -> str:
    return order_id


def pay(order_id: str) -> str:
    try:
        return charge_card(order_id)
    except TimeoutError as error:
        logger.error("payment failed: %s", error)
        raise
