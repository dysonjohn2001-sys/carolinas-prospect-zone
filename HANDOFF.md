# HANDOFF

Read this before starting any task. Update it at the end of every task.

This file is public. Keep it to engineering facts. No names, no personal context.

Last updated: 2026-12-22 (end of Sprint 0)

## Current goals

1. Take the single-family training app to a team app in ten one-week sprints.
2. Keep the site deployable after every sprint.
3. Next up: **Sprint 1, backend and sign-in.**

## Sprint status

| Sprint | Goal | Status |
| --- | --- | --- |
| 0 | Repository and deploy | Built and green in CI; first Pages deploy waits on the repository's Pages setting |
| 1 | Backend and sign-in | Next |
| 2 | Migration and cutover | |
| 3 | Video up to 700 MB | |
| 4 | AI coach on the server | |
| 5 | Team, roles and brand | |
| 6 | Stats and arm care | |
| 7 | Assignments and routines | |
| 8 | Practice plans and coach line-up | |
| 9 | Hardening and team launch | |

Each sprint follows: plan → test → implement → review → verify → remember → improve.

## What Sprint 0 shipped

- One HTML file split into 35 modules plus hand-written start-up and demo
  services. The split was mechanical: code was sliced from the old page and the
  imports were computed by a parser, so no logic was retyped.
- Demo mode: mock store in `localStorage`, clip files in IndexedDB, a sample
  reviewer, ordinary browser downloads.
- Vite build, 89 unit tests, 29 phone-size browser tests, name scan, lint.
- The "Diamond" design's foundation: tokens (`src/styles/tokens.css`), the two
  font families, and six shared parts (`src/ui/parts.js`, `src/styles/parts.css`)
  with a gallery at `parts.html`. Existing screens still use the old stylesheet;
  they move onto the shared parts in Sprint 2.
- GitHub Actions: test on every push, deploy `main` to Pages.
- Self-hosted fonts and a content security policy: the page makes no request
  outside its own origin.

Evidence: [docs/tdd/sprint-0.tdd.md](docs/tdd/sprint-0.tdd.md).

## Architecture decisions (all on free tiers)

- Static app on GitHub Pages from this public repository.
- Supabase free plan for Postgres with row-level security, Edge Functions and
  Google sign-in. A scheduled ping keeps the free project from pausing.
- Video on Cloudflare R2 free tier, one private bucket, uploads in parts through
  signed links. 700 MB limit per file.
- The AI key lives only in a server function. Prompt text is server-side and is
  filled from the player's profile. No prompt text in `src/`.
- Plain JavaScript modules. The screens talk to four service slots in
  `src/store/services.js`: `db`, `assets`, `dl`, `reviewer`.

## Service interfaces (what later sprints must implement)

| Slot | Interface | Demo implementation | Replaced in |
| --- | --- | --- | --- |
| `db` | `collection(path).doc(id).set(data)`, `.delete()`, `collection(path).onSnapshot(cb, err)` | `src/store/mock-store.js` | Sprint 1 |
| `assets` | `upload(blob, {type}) -> {id, contentType, sizeBytes}`, `delete(id)`, `url(id)` | `src/store/demo-files.js` | Sprint 3 |
| `dl` | `save({filename, data})` | `src/store/downloads.js` | stays |
| `reviewer` | `limits.maxFrames`, `review({clip, options, frames, drillNames, signal, onText})` | `src/coach/demo-reviewer.js` | Sprint 4 |

`tests/contract/store-contract.js` is the store's contract. Sprint 1 runs it
against the real adapter as well as the mock.

## Past failures, fixes, and how to avoid a repeat

| What went wrong | Fix applied | Do this going forward |
| --- | --- | --- |
| CSV export quoted every value twice, so any note with a comma or a quote was wrapped in extra quote marks. It had gone unnoticed because no test covered exports. | `toCSV` now quotes once (`src/core/csv.js`). Unit and browser tests cover it. | Write a characterization test for every output format before touching it. |
| Test scripts from earlier build sessions lived only in a chat workspace and were lost. | Rewritten and committed under `tests/`. | Tests live in the repository from the first commit. |
| The old page carried a player's name, age, team and position in its AI prompt and in screen text. | Prompt removed from source; strings made neutral; name scan in the build. | The prompt is server-side only. Run `npm run scan:names` before every commit. |
| The old page loaded fonts from a third-party host. | Fonts are bundled. A browser test fails if any request leaves the origin. | No third-party requests without a decision recorded here. |
| A lint-rule relaxation was proposed to get two old lines through. | Fixed the two source lines instead. | Fix the code, not the config. |
| The stored review field for "what to tell the player" had a personal name in its key. | Renamed to `tellPlayer`. | Sprint 2 import must map the old key to `tellPlayer`. The old key is not written in this repository; read it from the backup file. |

## Known limits of Sprint 0

- Demo data lives in one browser. Clearing site data erases it.
- Stored clips are capped at 32 MB (larger files are shrunk on the device to
  720p without sound, 3 minutes at most). Sprint 3 lifts this.
- The reviewer returns one fixed sample. It does not look at the clip.
- The focus areas and equipment list in `src/core/constants.js` are fixed
  lists. Sprint 5 makes them per player.
- The name scan's deny-list is salted hashes. That keeps names out of plain
  text and search; it is not a secret against a determined guess.
- `window.__cpz.failWrites()` exists in demo mode as a test hook.
- `eslint.config.js` turns off `no-constant-binary-expression` and
  `no-useless-assignment` for `src/`. Neither was needed in the end; remove them
  when the config is next touched.

## Design rules in code

- New screens use only the tokens in `src/styles/tokens.css` and the parts in
  `src/ui/parts.js`. Classes are prefixed `cz-` and live under a `.cz` scope so
  they cannot leak into unconverted screens.
- The old stylesheet had its own `--ink`. It is now `--ink-old`, because the
  design token `--ink` has a different value. Delete `--ink-old` with the last
  old screen.
- The focus ring is ink on light surfaces and white on ink surfaces (nav bar).
- The design is light only. The old screens still follow the phone's dark mode.
  Decide what a converted screen does in dark mode before Sprint 2.
- Old screens still contain tick and arrow characters. The design allows no
  emoji; replace them with line icons as each screen is converted.

## Working notes

- Phone tests need a browser that can decode VP8 (`tests/fixtures/swing.webm`).
  Playwright's Chromium can. Locally, `PW_CHANNEL=chrome` uses installed Chrome.
- `CPZ_BASE_URL` points the phone tests at another host.
- Collections live under `lab/demo/` in demo mode (`P()` in
  `src/store/services.js`). Sprint 1 scopes this by team and player.
- localStorage keys: `cpz-demo-db`, `cpz-pend`, `cpz-mode`, `cpz-live`.

## Process change carried into Sprint 1

Run the parity or contract suite against the thing being replaced **before**
replacing it. It found a real bug in Sprint 0 that reading the code had missed.
