# Rule performance baseline (2026-12-05, 7 rules)

Python 3.13 in a Linux container, 7 timed runs per case, medians. Rule time covers everything the plugin does
per file (settings, finding the handlers and all seven rules) with cold caches; parsing is done up front and
not counted, as flake8 parses once for every plugin. Generated files are 80 lines, the same as the ESLint
benchmark's generated cases, and about half of every file is error handling (`try`/`except` with logging,
`raise ... from`). Re-run with `uv run python bench/run.py --files <n>` and compare.

| Case                            | Files |  Lines | Rules ms / file | Rules ms / 1k lines |
| ------------------------------- | ----: | -----: | --------------: | ------------------: |
| generated 100 files x 80 lines  |   100 |   8000 |           0.278 |                3.47 |
| generated 1000 files x 80 lines |  1000 |  80000 |           0.305 |                3.82 |
| generated 5000 files x 80 lines |  5000 | 400000 |           0.284 |                3.55 |

CI (`python-bench` in `.github/workflows/ci.yml`) runs the 1000-file case and fails above 5 ms per
1,000 lines, the same budget as the ESLint plugin.

The cost grows with the amount of error handling, not the size of the file: `raise`, `with` and `except`
are found by walking statement bodies only, and only the bodies of `except` clauses are walked down to
expressions (once per clause, shared by every rule). Walking statements instead of the whole tree took the
first version from 18.6 to 4.9 ms per 1,000 lines on a file that was all error handling.
