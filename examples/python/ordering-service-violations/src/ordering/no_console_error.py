# expect: ERV007
"""The traceback goes to stderr: no level, no request id, and the log pipeline does not collect it."""

import traceback


def charge_card(order_id: str) -> str:
    return order_id


def pay(order_id: str) -> str:
    try:
        return charge_card(order_id)
    except TimeoutError:
        traceback.print_exc()
        raise
