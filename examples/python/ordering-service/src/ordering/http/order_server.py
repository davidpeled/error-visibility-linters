"""The only place that turns errors into responses.

Expected errors (`AppError`) become their status; anything else is a bug: it is logged with its traceback
and answered with 500.
"""

from __future__ import annotations

import json
import logging
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from ordering.domain.order_repository import Order
from ordering.domain.order_service import OrderService
from ordering.errors import AppError, ValidationError
from ordering.http.request_parser import parse_json

logger = logging.getLogger(__name__)
ROUTE = re.compile(r"^/orders/([\w-]+)(/pay)?$")


def _order_json(order: Order) -> dict[str, Any]:
    return {"id": order.id, "amountCents": order.amount_cents, "status": order.status}


def build_server(port: int, orders: OrderService) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, body: dict[str, Any]) -> None:
            self.send_response(status)
            self.send_header("content-type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def _handle(self) -> tuple[int, dict[str, Any]]:
            match = ROUTE.match(self.path)
            if match is None:
                return 404, {"code": "ROUTE_NOT_FOUND"}
            if match.group(2):
                return 200, _order_json(orders.pay(match.group(1)))
            length = int(self.headers.get("content-length", "0"))
            body = parse_json(self.rfile.read(length))
            amount = body.get("amountCents")
            if not isinstance(amount, int):
                raise ValidationError("amountCents is required")
            return 201, _order_json(orders.place(match.group(1), amount))

        def do_POST(self) -> None:  # noqa: N802 - the name http.server calls
            try:
                status, body = self._handle()
            except AppError as error:
                status, body = error.status, {"code": error.code, "message": str(error)}
            except Exception:  # noqa: ERV003 - the last-resort handler: anything else is a bug
                logger.exception("request failed", extra={"fields": {"path": self.path}})
                status, body = 500, {"code": "INTERNAL"}
            self._send(status, body)

    return ThreadingHTTPServer(("", port), Handler)
