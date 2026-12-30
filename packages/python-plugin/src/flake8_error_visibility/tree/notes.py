"""The notes file: what an assistant (or a person) adds to the graph the parser read.

`links` connect calls the parser could not follow, and `cuts` remove calls it followed although no
error travels back through them. Everything else is text for the page. A note that names a function
or a line that does not exist is an error, so a page never shows a made-up place.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from .extract import Facts, Json, Site

KEYS = frozenset({"title", "summary", "functions", "errors", "links", "cuts"})


class NotesError(ValueError):
    """The notes file cannot be used. The message lists every problem in it."""


def _texts(value: object, key: str, problems: list[str]) -> dict[str, str]:
    if isinstance(value, Mapping) and all(isinstance(text, str) for text in value.values()):
        return dict(value)
    problems.append(f"{key} must map names to text")
    return {}


def load_notes(path: Path) -> Json:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise NotesError(f"cannot read {path}: {error}") from error
    if not isinstance(raw, dict):
        raise NotesError(f"{path} must hold a JSON object")
    return raw


def apply_notes(raw: Mapping[str, Any], facts: list[Facts]) -> Json:
    """Add the links to the call sites and return the texts for the page."""
    by_id = {item.id: item for item in facts}
    problems = [
        f"unknown key {key!r}, allowed: {', '.join(sorted(KEYS))}"
        for key in sorted(set(raw) - KEYS)
    ]
    notes: Json = {}
    for key in ("title", "summary"):
        if key in raw:
            if isinstance(raw[key], str):
                notes[key] = raw[key]
            else:
                problems.append(f"{key} must be text")
    notes["functions"] = _texts(raw.get("functions", {}), "functions", problems)
    problems += [f"no function {name}" for name in notes["functions"] if name not in by_id]
    notes["errors"] = _texts(raw.get("errors", {}), "errors", problems)
    raised = {entry["error"] for item in facts for entry in item.raises}
    problems += [f"nothing raises {name}" for name in notes["errors"] if name not in raised]

    for key, change in (("links", _add), ("cuts", _remove)):
        notes[key] = raw.get(key, [])
        if not isinstance(notes[key], list):
            problems.append(f"{key} must be a list")
            continue
        found = (_change(entry, by_id, change) for entry in notes[key])
        problems += [problem for problem in found if problem]
    if problems:
        raise NotesError("\n".join(f"- {problem}" for problem in problems))
    return notes


def _change(
    entry: object, by_id: Mapping[str, Facts], change: Callable[[list[Site], str, str], bool]
) -> str | None:
    if not isinstance(entry, Mapping) or set(entry) != {"from", "line", "to", "why"}:
        return f"a link or a cut needs exactly from, line, to and why: {json.dumps(entry)}"
    for end in ("from", "to"):
        if entry[end] not in by_id:
            return f"no function {entry[end]}"
    sites = [site for site in by_id[entry["from"]].sites if site.line == entry["line"]]
    if change(sites, entry["to"], str(entry["why"])):
        return None
    return f"{entry['from']} has no such call on line {entry['line']}"


def _add(sites: list[Site], to: str, why: str) -> bool:
    if not sites:
        return False
    # Several calls on a line: the one the parser could not follow is the one to link.
    site = next((site for site in sites if site.open), sites[0])
    site.to.append(to)
    site.why = why
    return True


def _remove(sites: list[Site], to: str, _why: str) -> bool:
    found = [site for site in sites if to in site.to]
    for site in found:
        site.to.remove(to)
    return bool(found)
