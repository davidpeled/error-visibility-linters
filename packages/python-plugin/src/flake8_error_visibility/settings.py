"""Project settings: the defaults and `[tool.error-visibility]` in `pyproject.toml`.

Every default here can be overridden from `[tool.error-visibility]`. This module is the
counterpart of `settings.ts` in the ESLint plugin.
"""

from __future__ import annotations

import tomllib
from collections.abc import Mapping
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

TABLE = "tool.error-visibility"

DEFAULT_LOGGERS: tuple[str, ...] = ("logger", "log", "logging")
"""Logger object names: `logger.error(...)`, `self._log.warning(...)`, `logging.exception(...)`."""

DEFAULT_LOG_METHODS: tuple[str, ...] = (
    "critical",
    "fatal",
    "exception",
    "error",
    "warning",
    "warn",
    "info",
    "debug",
    "log",
    "msg",
)

SETTINGS_KEYS = frozenset({"loggers", "log_methods", "rules", "select", "ignore"})


class ConfigError(ValueError):
    """`[tool.error-visibility]` holds a value the plugin cannot use."""


def normalize(name: str) -> str:
    """Lower-case and drop leading `_`, so `_logger`, `__log` and `Logger` compare equal."""
    return name.lstrip("_").lower()


@dataclass(eq=False, frozen=True)
class Settings:
    project_root: Path
    loggers: frozenset[str]
    """Normalized logger names."""
    log_methods: frozenset[str]
    rules: Mapping[str, Mapping[str, Any]]
    select: tuple[str, ...]
    ignore: tuple[str, ...]


def _str_list(value: object, key: str) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ConfigError(f"[{TABLE}] {key} must be a list of strings.")
    return list(value)


def _table(value: object, key: str) -> Mapping[str, Any]:
    if not isinstance(value, Mapping):
        raise ConfigError(f"[{TABLE}] {key} must be a table.")
    return value


def build_settings(raw: Mapping[str, Any], project_root: Path) -> Settings:
    """Resolve a `[tool.error-visibility]` table (possibly empty) against the defaults."""
    unknown = sorted(set(raw) - SETTINGS_KEYS)
    if unknown:
        raise ConfigError(
            f"[{TABLE}] has unknown key(s): {', '.join(unknown)}. "
            f"Allowed: {', '.join(sorted(SETTINGS_KEYS))}."
        )
    loggers = _str_list(raw.get("loggers", list(DEFAULT_LOGGERS)), "loggers")
    log_methods = _str_list(raw.get("log_methods", list(DEFAULT_LOG_METHODS)), "log_methods")
    rules = _table(raw.get("rules", {}), "rules")
    for rule_name, options in rules.items():
        _table(options, f"rules.{rule_name}")
    return Settings(
        project_root=project_root.resolve(),
        loggers=frozenset(normalize(name) for name in loggers),
        log_methods=frozenset(log_methods),
        rules=rules,
        select=tuple(_str_list(raw.get("select", []), "select")),
        ignore=tuple(_str_list(raw.get("ignore", []), "ignore")),
    )


@cache
def _find_pyproject(directory: Path) -> Path | None:
    for candidate in (directory, *directory.parents):
        pyproject = candidate / "pyproject.toml"
        if pyproject.is_file():
            return pyproject
    return None


@cache
def _load(pyproject: Path | None, fallback_root: Path) -> Settings:
    if pyproject is None:
        return build_settings({}, fallback_root)
    with pyproject.open("rb") as handle:
        try:
            data = tomllib.load(handle)
        except tomllib.TOMLDecodeError as error:
            raise ConfigError(f"{pyproject} is not valid TOML: {error}") from error
    raw = data.get("tool", {}).get("error-visibility", {})
    return build_settings(_table(raw, ""), pyproject.parent)


@cache
def _resolve_dir(directory: Path) -> Path:
    return directory.resolve()


def resolve_path(path: Path) -> Path:
    """`path.resolve()` with the directory part cached: resolving is the costliest step."""
    return _resolve_dir(path.parent) / path.name


def settings_for(path: Path) -> Settings:
    """Settings from the nearest `pyproject.toml` above `path`, loaded once per project."""
    pyproject = _find_pyproject(resolve_path(path).parent)
    return _load(pyproject, Path.cwd().resolve() if pyproject is None else pyproject.parent)


def clear_caches() -> None:
    """Forget loaded settings (for tests and long-running editors)."""
    _find_pyproject.cache_clear()
    _load.cache_clear()
    _resolve_dir.cache_clear()
