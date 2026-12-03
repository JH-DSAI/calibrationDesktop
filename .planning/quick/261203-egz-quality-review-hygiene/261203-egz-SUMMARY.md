---
phase: quick-261203-egz
plan: 01
status: complete
---

# Quick 261203-egz: Quality-review hygiene

## Commits
- fc383eb: scrub VM password from AUTOMATION.md and DESIGN.md; docs now use `sshpass -e` and tell readers to `export SSHPASS` from a local secret store
- 1b9b892: `npm test` (typecheck + 10 node tests), `license` field, inline results-transform fixture, fixed stale WR-07 `ci` offset assertions, `.github/workflows/test.yml`
- f2c1336: Apache-2.0 LICENSE (Copyright 2026 Johns Hopkins University) and README.md

## Verification
- `npm test` exits 0 locally (Node 22.22.2).
- CI simulation (tracked + new non-ignored files copied to a temp dir, `npm ci` then `npm test`) passed on Node 22.22.2. Docker was not available, so Node 20 was not exercised locally.
- Final leak check (`git grep --untracked -F` with the runtime-extracted value): clean.

## Deviations
None.

## Follow-up for the user
- Rotate the calib-win01 VM password in Azure. The old value remains in git history by decision (no history rewrite).
