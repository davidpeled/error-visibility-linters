# expect: ERV002
"""A failed lookup and a missing order look the same to the caller, and nothing is logged."""

import contextlib
import os


def fetch_order(order_id: str) -> dict[str, str]:
    return {"id": order_id}


def find_order(order_id: str) -> dict[str, str] | None:
    try:
        return fetch_order(order_id)
    except LookupError:
        return None


def remove_receipt(path: str) -> None:
    with contextlib.suppress(OSError):
        os.remove(path)
