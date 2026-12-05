"""Charges orders through the payment provider's HTTP API."""

from __future__ import annotations

import json
import urllib.error
import urllib.request

from ordering.errors import PaymentFailedError


class PaymentClient:
    def __init__(self, base_url: str) -> None:
        self._base_url = base_url

    def charge(self, order_id: str, amount_cents: int) -> str:
        body = json.dumps({"orderId": order_id, "amountCents": amount_cents}).encode()
        request = urllib.request.Request(f"{self._base_url}/charges", data=body, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                charge_id: str = json.load(response)["chargeId"]
        except (urllib.error.URLError, TimeoutError, KeyError) as error:
            raise PaymentFailedError(order_id) from error
        return charge_id
