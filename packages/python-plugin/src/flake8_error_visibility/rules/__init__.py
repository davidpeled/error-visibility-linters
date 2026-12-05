"""The rule registry. Codes never change meaning and are never reused."""

from __future__ import annotations

from ..rule import Rule
from . import (
    log_error_object,
    no_broad_catch,
    no_console_error,
    no_empty_catch,
    no_generic_error,
    no_swallowed_error,
    require_error_cause,
)

RULES: tuple[Rule, ...] = (
    no_empty_catch.RULE,
    no_swallowed_error.RULE,
    no_broad_catch.RULE,
    require_error_cause.RULE,
    log_error_object.RULE,
    no_generic_error.RULE,
    no_console_error.RULE,
)

CONFIG_ERROR_CODE = "ERV000"
"""Reported at the top of a file when `[tool.error-visibility]` cannot be used."""

__all__ = ["CONFIG_ERROR_CODE", "RULES"]
