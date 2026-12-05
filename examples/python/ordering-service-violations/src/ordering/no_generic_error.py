# expect: ERV006
"""Callers, logs and alerts can only tell this error apart by parsing its message."""


def assert_quantity(quantity: int) -> None:
    if quantity <= 0:
        raise Exception(f"quantity must be positive, got {quantity}")
