# Rule performance baseline (2026-12-05, 7 rules)

Node v22.23.5, 3 timed run(s) per case after one warm-up, medians. Times are totals for the whole repository. Measured in a Linux container on generated repositories where every file is error handling (error classes, `try`/`catch` with logging and wrapping, promise `.catch`). Re-run with `npm run bench` and compare.

| Case                             | Files |  Lines | Wall (ms) | Parse (ms) | Rules (ms) | Rules ms / file | Rules ms / 1k lines | Reports |
| -------------------------------- | ----: | -----: | --------: | ---------: | ---------: | --------------: | ------------------: | ------: |
| generated 100 files x 80 lines   |   100 |   8125 |       344 |        231 |       14.1 |           0.141 |               1.732 |       0 |
| generated 1000 files x 80 lines  |  1000 |  81250 |      2762 |       1853 |      113.9 |           0.114 |               1.401 |       0 |
| generated 5000 files x 80 lines  |  5000 | 406250 |     13455 |       9292 |      623.7 |           0.125 |               1.535 |       0 |
| generated 1000 files x 400 lines |  1000 | 403500 |     10414 |       7655 |      411.6 |           0.412 |               1.020 |       0 |

## Time per rule (ms)

The first rule to visit a handler body (`log-error-object`, alphabetically) walks it once and caches the result; the other rules read the cache, which is why it carries most of the time.

| Case                             | log-error-object | no-broad-catch | no-console-error | no-empty-catch | no-generic-error | no-swallowed-error | require-error-cause |
| -------------------------------- | ---------------: | -------------: | ---------------: | -------------: | ---------------: | -----------------: | ------------------: |
| generated 100 files x 80 lines   |             8.86 |           0.67 |             2.22 |           0.24 |             0.69 |               0.64 |                1.05 |
| generated 1000 files x 80 lines  |            70.77 |           4.98 |            16.24 |           2.40 |             5.55 |               4.37 |                6.82 |
| generated 5000 files x 80 lines  |           377.19 |          28.13 |            95.62 |          17.06 |            26.36 |              26.48 |               49.28 |
| generated 1000 files x 400 lines |           284.09 |          20.19 |            38.20 |           4.39 |             8.91 |              16.31 |               28.79 |

A first version walked each handler body again in every rule, with `Object.entries` on every node: 4.1 ms per 1,000 lines. Walking each body once per lint run (a `WeakMap` keyed by the body node, shared by all rules) took it to 1.4 ms.
