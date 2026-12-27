# VERIFICATION — Until Payday v1.1

> Published copy: machine-local absolute paths from the original verification
> environment have been redacted; the checks below were run on the original
> tree, whose tracked content is identical to this repository. The `btest/`
> harness itself was environment-specific (pinned local verifier + local
> static server) and is not part of the published tree; its screenshots are
> kept under `evidence/`.

Date: 2026-12-27. Environment: Windows 11, Node v26.15.0, Python 3.14.9, Chromium via agent-browser 0.45.1 (mobile viewport 390×844 @2x), local origin http://127.0.0.1:8931.

## 1. Static gates (pinned hermes-verify root 0.3.0)

Root: hermes-verify 0.3.0 (pinned local tool root, path redacted)
Tree hash: `621d4a46aae53e7938fbc011c955ca1bfe620990d6dc4fa360d9d87f0f9312f9`

- `preflight.mjs` → exit 0 (all 14 capabilities at pinned versions, tree intact)
- `selftest.mjs` → 0 failures (every tool proven to fire on known-bad input)
- `hermes-verify.mjs .` → **verdict: pass**
  - oxlint 1.99.0: 1 JS target (inline script), 0 diagnostics
  - ast-grep 0.51.4: 5 rules, no matches
  - gitleaks 8.30.1: no leaks (`scanned ~100902 bytes … no leaks found`)
  - html-check: lang, title, alt, href, local refs OK
  - knip / dependency-cruiser / react-doctor: skip (no package.json, no React) — inapplicable, not failures
- `ANTI_SLOP_GATE=1 anti-slop-gate.mjs . --profile slop` → **exit 0, 0 findings**
  - (first run flagged 2 real findings — conditional empty-object spread and `typeof` boundary checks in `isInt`/`exportedAt` — both fixed and re-verified clean)

Raw evidence (report.json + per-tool logs) was produced in a local verifier output directory and is not part of the published tree.

## 2. Real browser/DOM flow (agent-browser, mobile viewport)

Harness: `btest/` (14 scripts, `run_btests.sh`), screenshots in `evidence/`.
v1.0 was served as `until-payday-v1.0-ref/` on the same origin to prove storage continuity.

| # | Check | Result |
|---|-------|--------|
| T01 | v1.0 adds expense «v1-seed-check» 123,45 ₽ via real UI → `untilPayday.v1` written | PASS (amountMinor 12345) |
| T02 | v1.1 on same origin loads v1.0 state unchanged; data card, buttons present; rollback row hidden | PASS |
| T03 | `buildBackup()` envelope: format/schemaVersion/app/exportedAt/state.version=1, 6 cat / 3 bills / 8 exp, 1885 B | PASS |
| T04 | State mutated after snapshot («post-export-marker», 9 expenses) | PASS |
| T06 | Import file selected → preview visible, warns about replacement, mentions rollback; **`localStorage` byte-identical before confirm**; rollback key not created | PASS (no silent overwrite) |
| T07 | «Применить и заменить» → marker gone, seed back, rollback holds pre-import state, rollback row visible, preview closed | PASS |
| T08 | «↩ Отменить перенос» → marker state restored; rollback swapped (reversible both ways) | PASS |
| T09 | Validation matrix — 17 malformed variants each rejected with expected first error: no format marker, schemaVersion 2, state version 2, float amount, string amount, negative reserve, huge amount (1e15), payday 32, payday 25.5, dangling categoryId, date 2026-13-40, duplicate category id, empty categories, paid without paidDate, unpaid with paidDate, dangling billId, id with `<">` chars | PASS (all rejected) |
| T09b | Unknown keys stripped from clean state; `__proto__` id accepted without pollution; own backup validates | PASS |
| T11 | Malformed JSON file → error panel («не читается как JSON», «данные не менялись»), state unchanged | PASS |
| T12 | File ~2.4 MB → rejected («слишком большой … максимум 1 048 576»), state unchanged | PASS |
| T14 | XSS payload in imported category name (`<img onerror>`) and expense title (`<svg onload>`) → no script execution (`window.__xss` undefined), no img/svg elements, literal text rendered; rollback restored normal state | PASS |
| T15 | Planted semantically-broken rollback snapshot (`bills: "broken"`) → discarded on next render, rollback row hidden, app and state untouched | PASS |

Screenshots: `evidence/01-mobile-initial.png` (v1.1 home, mobile), `02-import-preview.png` (preview panel with Apply/Cancel), `03-import-error.png` (error panel), `04-mobile-final.png` (restored state).

## 3. Independent code review (subagent) and fixes

An independent reviewer subagent audited `index.html` against the requirements. Result: 0 blockers, **2 MAJOR + 5 MINOR** findings — all fixed and re-verified:

- **M1 (MAJOR)** — `saveState()` was unguarded on the import/undo path: a quota failure could leave memory, `localStorage` and the rollback key inconsistent. Fixed: `saveState()` now returns success and toasts on failure; `applyImport`/`undoRestore` revert memory, storage and rollback on failure.
- **M2 (MAJOR)** — `readRollback()` only shallow-checked the snapshot; a semantically broken rollback could be persisted into the primary key and wedge the app on next load. Fixed: rollback snapshots now pass the same strict `validateState()` as backup files (validator was refactored out of `validateBackup`); broken snapshots are discarded (see T15).
- **m1 (MINOR)** — per-field bound allowed aggregate sums > 2^53. Fixed: `MAX_MINOR` 1e12 → 1e11 (1 млрд ₽); max aggregate 20000×1e11 = 2e15 < 2^53.
- **m2 (MINOR)** — whitespace-only names/titles passed import. Fixed: trim before length checks.
- **m3 (MINOR)** — rollback row label became false after undo. Fixed: neutral wording («Сохранён снимок данных…»).
- **m4 (MINOR)** — preview didn't mention intervening edits. Fixed: warnline notes they go into the rollback copy.
- **m5 (MINOR)** — preview/error/rollback/toast were not announced to screen readers. Fixed: `aria-live="polite"` on `#importPreview`/`#rollbackRow`, `role="status"` + `aria-live` on the toast.

New regression cases added to the suite: `wsCatName`, `wsBillTitle` (T09) and **T15** — a planted semantically-broken rollback is discarded, row hidden, app and state untouched: PASS.

After fixes: syntax OK, hermes-verify pass, anti-slop gate 0 findings, full browser matrix re-run — all groups PASS (results above regenerated on the hardened build).

## 4. Release artifact

`python3 scripts/build_release.py` run twice → byte-identical output:

```
release/until-payday-v1.1.0.zip  (20556 bytes)
sha256: f01fee4a913ec1aa7844722da742e81afc93e2aea6079e24ebe7a4ffb317dbef
```

Zip members verified byte-identical to source (`diff` after extraction): `index.html`, `README.md`, `CHANGELOG.md`.

## 5. Git

The verified working tree was published to GitHub as a fresh single-commit
import of this exact content (the original local history contained
machine-specific paths and is not published). See the repository history.

## 6. Preservation

The accepted v1.0 release in the original local portfolio checkout was not
modified (read-only copy used for the continuity test and the baseline).
