# expect: ERV004
"""The provider's error (timeout? declined card?) is cut from the explicit chain."""


class PaymentFailedError(Exception):
    pass


def charge_card(order_id: str) -> str:
    return order_id


def pay(order_id: str) -> str:
    try:
        return charge_card(order_id)
    except TimeoutError as error:
        raise PaymentFailedError(f"payment failed for {order_id}: {error}") from None
