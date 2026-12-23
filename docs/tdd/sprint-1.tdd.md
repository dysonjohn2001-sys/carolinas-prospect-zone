# Sprint 1 — test record

Plan: [docs/plans/sprint-1.plan.md](../plans/sprint-1.plan.md)

## Order of work

1. Tests written first: `tests/api/auth.test.js`, `tests/api/access.test.js`,
   `tests/api/store.test.js`, with the harness that runs the Worker in Miniflare.
2. Run before any Worker or adapter code existed: 3 files failed, 0 tests ran
   (no Worker entry file, no adapter module).
3. Worker written: 38 of 38 Worker tests passed on the first run.
4. Adapter written: the contract suite and the adapter's own tests passed.
5. Sign-in screens written, then `tests/e2e/signin.spec.js`: 7 of 7 passed.
6. Review, fixes, and three more tests.

## Results (2026-12-23)

| Check | Result |
| --- | --- |
| Lint | clean |
| Name scan (source) | clean |
| Unit and Worker tests | 143 passed (89 from Sprint 0, 54 new) |
| Phone tests, demo build | 29 passed, unchanged from Sprint 0 |
| Phone tests, signed in against the local backend | 7 passed |
| App JavaScript, compressed | 35.0 KB demo build, 38.7 KB with the backend (target: under 300 KB) |
| Worker upload | 22 KB, 6.4 KB compressed |

## Acceptance checks

| Check | Evidence |
| --- | --- |
| Contract suite passes on both stores | `tests/unit/mock-store.test.js`, `tests/api/store.test.js` |
| Access matrix: zero cross-family reads or writes | `tests/api/access.test.js` "worker: access matrix": head coach, coach, parent A, parent B, stranger, signed-out caller and a second team, on list, save and delete |
| Sign-in refuses a wrong state, a reused code, a wrong verifier, an unverified email, an expired session | `tests/api/auth.test.js` |
| Only the owner account sets up the first team, once | `tests/api/auth.test.js` "first-time team set-up" |
| Phone flow: sign in, set up, add, edit, delete, reload, sign out | `tests/e2e/signin.spec.js` |
| A second account sees the not-on-a-team screen and no data | `tests/e2e/signin.spec.js`; the test also asserts that no document request was made |
| Demo build unchanged, no outside requests | `tests/e2e/demo.spec.js`, `flows.spec.js`, `clips.spec.js`, `parts.spec.js` |
| Live site: head coach signs in and uses every tab | **Open.** Needs the Google sign-in client (`docs/setup/backend.md`) |

## Rules broken on purpose

Each rule was removed from the code, the Worker tests were run, and the code was
restored. Every removal was caught.

| Rule removed | Tests that failed |
| --- | --- |
| A parent must be a guardian of the player | 3 |
| The player must be on the team in the address | 1 |
| The access check on document routes | 7 |
| The verifier must match the login code | 1 |
| Google must say the email is verified | 1 |
| An expired session is refused | 1 |
| Sign-in may only return to the app's address | 1 |
| Only the owner account may set up the team | 3 |

## Review findings and what was done

| Severity | Finding | Action |
| --- | --- | --- |
| High | The pending-save queue was shared by every account in a browser | Scoped per team and player |
| High | New screens showed the old navy header; contrast of the small label failed | Part now states its own background, color and position; phone test added |
| Medium | A refresh retried forever when offline and held up saves | Refresh gives up on a network error; test added |
| Medium | A refresh every minute would have used about a third of the free row-read allowance for a full team | Every five minutes, and when the app comes back into view |
| Medium | Focus was lost when a gate screen changed | Focus moves to the screen title; phone test added |
| Medium | A long email address overflowed its card | Long words wrap; phone test uses a long address |
| Medium | Sign-in errors opened as raw JSON in the browser | The two browser-facing routes answer in plain words; test added |
| Medium | The sign-in routes have no rate limit | Left for Sprint 9, recorded in HANDOFF |
| Low | `teamMode()` in `src/main.js` is about 80 lines | Left; it reads top to bottom and is covered by the phone tests |

## Design checklist (UIDESIGN section 10)

Checked on screenshots at 390 px and 1280 px wide for sign-in, not-on-a-team,
offline, set-up with an error, and loading.

- Tokens only; no new colors, fonts, radii or shadows.
- No white text on Carolina blue, no red, no emoji, uppercase only on the small label.
- Tap targets: buttons 50 px, text links 44 px, inputs 48 px; visible 3 px focus ring.
- States present: loading, saving ("Saving…"), error, offline, no access. The
  gate has no empty state of its own.
- No player or teammate data is shown before sign-in or to an account that is
  not on a team.
- No motion on these screens.
- New parts written back to UIDESIGN: text link, field, notice card, loading
  card, notice strip.

## In CI

The pull request's run failed twice on the signed-in phone tests before it
passed. The stand-in for Google had intercepted requests to Google's own
address; that worked only where Google could not be reached. The stand-in now
intercepts the Worker's redirect instead, and the third run was green: lint,
name scan, 143 unit and Worker tests, three builds, 36 phone tests.

## Known flake

One demo phone test ("add a link, catch a duplicate, and import a batch") failed
once when the suite ran with more workers than the machine has cores, and
passed alone and in two full runs with two workers. It waits on a toast that
shows for 2.6 seconds. CI runs two workers with one retry.
