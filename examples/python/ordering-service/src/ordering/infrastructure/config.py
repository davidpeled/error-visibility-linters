"""Config from the environment. A broken value fails startup, with the parse error chained."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import urlparse

from ordering.errors import ConfigError


@dataclass(frozen=True)
class Config:
    port: int
    payment_url: str


def load_config(env: Mapping[str, str]) -> Config:
    try:
        port = int(env.get("PORT", "3000"))
    except ValueError as error:
        raise ConfigError(f"PORT must be an integer, got {env.get('PORT')!r}") from error
    payment_url = env.get("PAYMENT_URL", "http://localhost:4000")
    if not urlparse(payment_url).scheme:
        raise ConfigError(f"PAYMENT_URL is not a URL: {payment_url!r}")
    return Config(port=port, payment_url=payment_url)
