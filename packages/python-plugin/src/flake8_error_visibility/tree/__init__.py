"""`erv-tree`: how errors travel through a project, as a call tree on an HTML page.

`symbols.py` collects the functions and classes, `extract.py` reads the calls, raises and handlers
of each function, `notes.py` adds what an assistant (or a person) wrote, and `cli.py` writes the
page. The page is generated from `tools/error-tree/`, where the graph's format is documented.
"""
