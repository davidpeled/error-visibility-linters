"""flake8 plugin and CLI that keep errors visible: nothing swallowed, causes kept, stacks logged."""

from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("flake8-error-visibility")
except PackageNotFoundError:  # pragma: no cover - running from a source tree without install
    __version__ = "0.0.0"

__all__ = ["__version__"]
