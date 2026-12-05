# expect: ERV001
"""The parse error disappears: the order silently keeps its old settings."""

import json
from typing import Any


def read_settings(raw: str) -> dict[str, Any]:
    settings: dict[str, Any] = {}
    try:
        settings = json.loads(raw)
    except ValueError:
        pass
    return settings
