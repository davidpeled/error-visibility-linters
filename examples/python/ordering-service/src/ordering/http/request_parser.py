"""Reads JSON request bodies."""

from __future__ import annotations

import json
from typing import Any

from ordering.errors import ValidationError


def parse_json(raw: bytes) -> dict[str, Any]:
    try:
        body = json.loads(raw or b"{}")
    except json.JSONDecodeError as error:
        raise ValidationError("The request body is not valid JSON") from error
    if not isinstance(body, dict):
        raise ValidationError("The request body must be a JSON object")
    return body
