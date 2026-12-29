"""`erv-tree`: write the error tree page of a project, or its graph as JSON for an assistant."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from importlib.resources import files
from pathlib import Path

from .. import __version__
from .extract import Json, build_graph, read_project
from .notes import NotesError, apply_notes, load_notes

IDES = (
    "vscode",
    "vscode-insiders",
    "cursor",
    "windsurf",
    "zed",
    "idea",
    "webstorm",
    "pycharm",
    "rider",
)
MARKER = "/*TREE_DATA*/"


def parse_args(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="erv-tree",
        description="Draw how errors travel through a project: a call tree on one HTML page, where "
        "every node opens the file, function or line in your editor.",
    )
    parser.add_argument("paths", nargs="*", type=Path, default=[Path()], help="files or folders")
    parser.add_argument("--error", metavar="NAME", help="only the calls that can end in this error")
    parser.add_argument("--notes", type=Path, metavar="FILE", help="JSON with texts and links")
    parser.add_argument("--json", action="store_true", help="print the graph instead of the page")
    parser.add_argument("--out", type=Path, default=Path("error-tree.html"), metavar="FILE")
    parser.add_argument("--ide", choices=IDES, default="vscode", help="editor the links open")
    parser.add_argument(
        "--root", type=Path, default=Path(), help="project folder; file names are relative to it"
    )
    parser.add_argument(
        "--link-root", metavar="DIR", help="project folder on the reader's machine, if different"
    )
    parser.add_argument(
        "--no-animation", action="store_true", help="start with the animation switched off"
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser.parse_args(argv)


def render(graph: Json) -> str:
    template = (
        files("flake8_error_visibility").joinpath("error_tree.html").read_text(encoding="utf-8")
    )
    # `<` never appears raw, so no text in the graph can close the script element.
    data = json.dumps(graph, ensure_ascii=False).replace("<", "\\u003c")
    return template.replace(MARKER, data)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    missing = [path for path in args.paths if not path.exists()]
    if missing:
        print(f"erv-tree: no such file or folder: {', '.join(map(str, missing))}", file=sys.stderr)
        return 2
    root = args.root.resolve()
    project, facts = read_project(args.paths, root)
    if args.error and not any(e["error"] == args.error for f in facts for e in f.raises):
        print(f"erv-tree: nothing raises {args.error}", file=sys.stderr)
        return 2
    try:
        notes = apply_notes(load_notes(args.notes), facts) if args.notes else {}
    except NotesError as error:
        print(f"erv-tree: {args.notes} does not fit the code:\n{error}", file=sys.stderr)
        return 2

    graph = build_graph(project, facts, root.name, args.error)
    if args.json:
        print(json.dumps(graph, indent=1, ensure_ascii=False))
        return 0
    page = {
        **graph,
        "root": args.link_root or root.as_posix(),
        "ide": args.ide,
        "animation": not args.no_animation,
        "focus": args.error,
        "notes": notes,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(render(page), encoding="utf-8")
    raises = sum(len(function["raises"]) for function in graph["functions"])
    print(
        f"{args.out}: {len(graph['functions'])} functions, {raises} raises, "
        f"{len(graph['unresolved'])} calls the parser could not follow"
    )
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
