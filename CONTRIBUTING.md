# Contributing — contributor checks

Until Payday is a single static `index.html` with **zero runtime dependencies**:
open the file and it works, offline, with all data in `localStorage`.
The tooling below exists only to verify contributions; nothing here ships in the
release zip.

## What CI runs

| Check | Command | What it proves |
|---|---|---|
| Deterministic release build | `python3 scripts/verify_release.py` | the release zip builds reproducibly and its members are byte-identical to the repo files (CI also compares members against the published v1.1.0 asset) |
| Browser tests | `npm run test:browser` | real Chromium flows: amount entry, persistence across reload, CSV export, JSON backup export, import preview → confirm → rollback, rejection of invalid/oversized files, and fully offline operation after load |

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs both on every pull
request and on pushes to `main`. No paid services are used.

## Running locally

Requirements: Python 3.10+ and Node.js 20+.

The npm scripts invoke `python3` (available on macOS/Linux and on Windows
installs that ship the `python3` alias). On Windows you can also run the
release check directly with `py scripts/verify_release.py`.

```bash
# 1. Deterministic release build check (no dependencies at all)
python3 scripts/verify_release.py        # Windows: py scripts/verify_release.py

# 2. Browser tests
npm ci --ignore-scripts                  # one pinned dev dependency: @playwright/test
npx playwright install chromium          # one-time browser download
npm run test:browser                     # serves the repo on 127.0.0.1 and drives Chromium
```

`npm test` runs both.

## Rules for changes

- Do not edit `index.html`, `README.md` or `CHANGELOG.md` as part of tooling
  changes: they are the release payload, and `verify_release.py` will fail by
  design if the zip stops matching the published artifact.
- All test data is fictional (`tests/fixtures/`, `(пример)` markers). Never
  commit real financial data, screenshots of real data, or local machine paths.
- No new runtime dependencies. The single browser-test dev dependency
  (`@playwright/test`) is pinned to an exact version; install with
  `npm ci --ignore-scripts`.
