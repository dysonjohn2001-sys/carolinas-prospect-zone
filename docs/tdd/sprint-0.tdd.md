# TDD evidence: Sprint 0

**Source plan**: [../plans/sprint-0.plan.md](../plans/sprint-0.plan.md)

## Journeys

- As a parent, I open the site on a phone and can use every screen the old page
  had, so that nothing is lost by moving it.
- As a parent, I see that the site is a demo and that my entries stay in my
  browser, so that I do not mistake it for saved team data.
- As the repository owner, I can make the code public without publishing a
  child's name, so that the team app can be hosted for free.

## Checkpoints

| Commit | Stage | Evidence |
| --- | --- | --- |
| `test: phone flows, unit tests and name scan…` | RED | `npm test`: 6 of 7 unit files fail on missing `src/` modules. Shared phone flows run against the pre-split page: 15 pass, 1 fails (CSV quoting). |
| `feat: split the single-file app into modules…` | GREEN for the split | `npm test`: 73 of 74. `npm run test:e2e`: 18 of 19. The one failure in each is the CSV bug, identical on old and new. |
| `fix: quote CSV values once` | RED → GREEN for the bug | `npm test`: 74 of 74. `npm run test:e2e`: 19 of 19. |

## Parity run

The 16 shared phone flows were run against the pre-split page (served locally
with a stand-in for its host services) and against the new build.

| | Pre-split page | New build, before the CSV fix | New build, after |
| --- | --- | --- | --- |
| Passed | 15 | 15 | 16 |
| Failed | 1 (CSV quoting) | 1 (CSV quoting) | 0 |

The pre-split page is not in this repository, so this run cannot be repeated
from here. The three demo-mode tests apply to the new build only.

## What the passing tests guarantee

| # | Guarantee | Test | Type |
| --- | --- | --- | --- |
| 1 | "Today" follows Eastern Time across both clock offsets | `dates.test.js` | unit |
| 2 | Weeks start on Monday; month ends and leap years are right | `dates.test.js` | unit |
| 3 | Every form of one YouTube link gets one duplicate key | `links.test.js` | unit |
| 4 | Only `http`/`https` links parse; only `https` links are rendered | `links.test.js` | unit |
| 5 | The five HTML characters are escaped | `links.test.js` | unit |
| 6 | Rep totals, range totals and streaks | `stats.test.js` | unit |
| 7 | CSV values are quoted once, with BOM and CRLF | `csv.test.js` | unit |
| 8 | AI output is type-checked and capped in length and count | `sanitize.test.js` | unit |
| 9 | The store contract: set, replace, delete, isolation, copies, unsubscribe | `mock-store.test.js` | contract |
| 10 | The mock store persists, survives damaged data, and can simulate an outage | `mock-store.test.js` | unit |
| 11 | The name scan finds a denied word in prose, identifiers and paths | `name-scan.test.js` | unit |
| 12 | Boot, quick log, plan/start/finish, skip and delete | `flows.spec.js` | browser |
| 13 | Drill create, filter, search, delete; library drill fills a workout row | `flows.spec.js` | browser |
| 14 | Video link add, duplicate warning, batch import, bad link refused | `flows.spec.js` | browser |
| 15 | Goals on Home; Player mode hides tabs and survives a reload | `flows.spec.js` | browser |
| 16 | A failed save is flagged, kept and retried without a duplicate | `flows.spec.js` | browser |
| 17 | Weekly target; CSV and JSON exports download with the right content | `flows.spec.js` | browser |
| 18 | Clip upload, playback after reload, review, add drill, plan workout, delete | `clips.spec.js` | browser |
| 19 | Demo banner and neutral labels; example data on first visit only | `demo.spec.js` | browser |
| 20 | No request leaves the site's own origin | `demo.spec.js` | browser |

## Known gaps

- No line-coverage figure was collected. The browser suite drives the screens;
  unit tests cover the pure logic.
- Not covered by a browser test: the on-device shrink for files over 32 MB, the
  700 MB picker limit, the 12-second "not confirmed yet" save path, the live
  workout's per-set counter, replace-link, goal observations and side-by-side
  compare. Sprint 3 rebuilds the shrink and upload path with its own tests.
- Tests run in Chromium at a phone viewport. Real iPhone Safari is checked by
  hand at the end of each sprint.
