"""`python -m ordering`: wire the service and serve it."""

from __future__ import annotations

import logging
import os

from ordering.domain.order_repository import OrderRepository
from ordering.domain.order_service import OrderService
from ordering.http.order_server import build_server
from ordering.infrastructure.config import load_config
from ordering.infrastructure.logging_setup import configure_logging
from ordering.infrastructure.payment_client import PaymentClient


def main() -> None:
    configure_logging()
    config = load_config(os.environ)
    orders = OrderService(OrderRepository(), PaymentClient(config.payment_url))
    server = build_server(config.port, orders)
    logging.getLogger(__name__).info("listening", extra={"fields": {"port": config.port}})
    server.serve_forever()


if __name__ == "__main__":
    main()
