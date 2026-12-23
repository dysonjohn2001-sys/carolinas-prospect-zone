# HANDOFF

Read this before starting any task. Update it at the end of every task.

This file is public. Keep it to engineering facts. No names, no personal context.

Last updated: 2026-12-23 (Sprint 1 merged and deployed; Google sign-in client set up; privacy and terms pages added)

## Current goals

1. Take the single-family training app to a team app in ten one-week sprints.
2. Keep the site deployable after every sprint.
3. **Sprint 1, backend and sign-in, is built and deployed.** One step is left
   and only the account owner can do it: create the Google sign-in client and
   add its two values to the Worker ([docs/setup/backend.md](docs/setup/backend.md)).
   Then the last acceptance check can run: the head coach signs in on a phone and
   adds, edits and deletes in every tab.
4. Next up: Sprint 2, migration and cutover.

## Sprint status

| Sprint | Goal | Status |
| --- | --- | --- |
| 0 | Repository and deploy | Done. Live on GitHub Pages since 2026-12-22 |
| 1 | Backend and sign-in | Built and deployed 2026-12-23. Waiting on the Google sign-in client for the live check |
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
- **Changed 2026-12-23: the backend is Cloudflare, not Supabase.** One Worker
  (`api/`) in front of one D1 database, both on the free plan. Reasons: one
  account instead of two (video in Sprint 3 uses the same one), no pausing of
  idle projects so no scheduled ping, and 7 days of point-in-time restore.
  The cost: sign-in and the who-sees-what rule are our own code. They live in
  `api/src/auth.js` and `canUsePlayer()` in `api/src/data.js`, and
  `tests/api/access.test.js` runs two made-up families against every route.
- Sign-in is Google only, through the Worker. No cookies: the session is a
  random token, stored hashed, sent as a Bearer header.
- Video on Cloudflare R2 free tier, one private bucket, uploads in parts through
  signed links. 700 MB limit per file.
- The AI key lives only in a server function. Prompt text is server-side and is
  filled from the player's profile. No prompt text in `src/`.
- Plain JavaScript modules. The screens talk to four service slots in
  `src/store/services.js`: `db`, `assets`, `dl`, `reviewer`.

## Service interfaces (what later sprints must implement)

| Slot | Interface | Demo implementation | Replaced in |
| --- | --- | --- | --- |
| `db` | `collection(path).doc(id).set(data)`, `.delete()`, `collection(path).onSnapshot(cb, err)` | `src/store/mock-store.js` | Done: `src/store/api-store.js` |
| `assets` | `upload(blob, {type}) -> {id, contentType, sizeBytes}`, `delete(id)`, `url(id)` | `src/store/demo-files.js` | Sprint 3 |
| `dl` | `save({filename, data})` | `src/store/downloads.js` | stays |
| `reviewer` | `limits.maxFrames`, `review({clip, options, frames, drillNames, signal, onText})` | `src/coach/demo-reviewer.js` | Sprint 4 |

`tests/contract/store-contract.js` is the store's contract. It runs against the
mock store (`tests/unit/mock-store.test.js`) and against the adapter talking to
the real Worker code (`tests/api/store.test.js`).

## What Sprint 1 shipped

- `api/`: the Worker. Routes are listed at the top of `api/src/index.js`.
  Tables are in `api/migrations/0001_init.sql`. The six collections are stored
  as JSON rows in `docs`, keyed by team, player, collection and id, so record
  shapes are exactly what the screens already write.
- `src/store/api-store.js`: the store adapter. Reads and writes on one
  collection run one after another. `refresh()` picks up other devices' changes
  when the app comes back into view and every five minutes.
- `src/auth/session.js` and `src/views/gate.js`: sign-in, first-time team
  set-up, invite landing, not-on-a-team, loading, error and offline screens, in
  the Diamond design. New shared parts: text link, field, notice card, loading
  card, notice strip.
- Modes: `app.config.json` names the backend. With an address the app opens on
  the sign-in screen; `?demo` in the address bar still opens the demo. With an
  empty address the whole site is the demo.
- Three builds: `build` (the site), `build:demo` and `build:team` (for the phone
  tests; they live under `node_modules/.cpz/` so lint and the name scan skip them).
- 54 new unit and Worker tests and 7 signed-in phone tests. Evidence:
  [docs/tdd/sprint-1.tdd.md](docs/tdd/sprint-1.tdd.md).

Deployed: Worker `cpz-api-dev` at `https://cpz-api-dev.cpz-team.workers.dev`,
database `cpz-dev`. The first deploy was made through the Cloudflare API from
the build session; later deploys run from the `deploy-api` job once the
repository has the two Cloudflare secrets.

## Past failures, fixes, and how to avoid a repeat

| What went wrong | Fix applied | Do this going forward |
| --- | --- | --- |
| CSV export quoted every value twice, so any note with a comma or a quote was wrapped in extra quote marks. It had gone unnoticed because no test covered exports. | `toCSV` now quotes once (`src/core/csv.js`). Unit and browser tests cover it. | Write a characterization test for every output format before touching it. |
| Test scripts from earlier build sessions lived only in a chat workspace and were lost. | Rewritten and committed under `tests/`. | Tests live in the repository from the first commit. |
| The old page carried a player's name, age, team and position in its AI prompt and in screen text. | Prompt removed from source; strings made neutral; name scan in the build. | The prompt is server-side only. Run `npm run scan:names` before every commit. |
| The old page loaded fonts from a third-party host. | Fonts are bundled. A browser test fails if any request leaves the origin. | No third-party requests without a decision recorded here. |
| A lint-rule relaxation was proposed to get two old lines through. | Fixed the two source lines instead. | Fix the code, not the config. |
| The stored review field for "what to tell the player" had a personal name in its key. | Renamed to `tellPlayer`. | Sprint 2 import must map the old key to `tellPlayer`. The old key is not written in this repository; read it from the backup file. |
| The first backend choice (Supabase) pauses free projects after a quiet week, and its keep-awake ping would itself be switched off by GitHub after 60 quiet days. | Moved to Cloudflare before any backend code was written. | Check what a free tier does when nobody uses it for a month, not only its size limits. |
| New screens drawn with the shared parts came out with the old navy header bar: the old stylesheet styles the bare `header` element, and the part did not state its own background, color and position. | `.cz-header` now sets all three. A phone test checks the header's resolved colors. | A shared part states every property the old stylesheet sets on its element. Look at a screenshot of every new screen before review; the tests had passed. |
| The footer links on the sign-in screen were drawn as the old fixed bottom bar, and the screen title showed a focus box on load. Same cause as the navy header: the old stylesheet styles the bare `nav` element, and the title is focused by the app. | `.cz-foot` states its position, padding, border and background; a title focused by the app shows no ring. Phone test added. | Screenshot before review, every time. Any part built on `header`, `nav` or `main` must override what the old stylesheet sets on that element until the old stylesheet is gone. |
| A long email address ran out of its card. | Cards, notices and captions wrap long words. The phone test uses a long address. | Test new screens with the longest realistic text. |
| The pending-save queue was one browser-wide list, so one account's unsent saves could have been sent as another's. | The queue is scoped per team and player (`scopePend`). | Anything kept in browser storage is keyed by who it belongs to. |
| A refresh that kept retrying while offline would have held up saves on the same collection. | A refresh gives up on a network error; only a listener's first load retries. Tested. | When work is queued, decide for each kind of job whether it may wait forever. |
| Miniflare 5 changed its options; the examples in its own README no longer validate. | The harness passes the old shape through `convertV4MiniflareOptions` and lists the Worker's modules by path. | Pin `miniflare` and `wrangler` exactly, and probe a tool in a scratch folder before writing tests on it. |
| The signed-in phone tests stood in for Google by intercepting requests to Google's address. That passed in the build session, which cannot reach Google, and failed in CI, where the browser followed the Worker's redirect to the real Google. | The test now intercepts the Worker's own `/auth/google/start`, reads its redirect, and returns the browser to the callback. Any request to Google is dropped. | A test double must not depend on the network being unreachable. Run new browser tests in CI on a branch before calling them done. |
| Vite 8 refuses a second `vite preview` for the same project. | The preview scripts pass `--bypass-lock`. | |
| `eslint.config.js` cannot be edited in the build session, and it had no entry for Worker code or `.mjs` test files. | Worker files declare their globals in a comment; the test server is a `.js` file. | Fold both into the lint config the next time it can be edited. |

## Privacy page and terms of service (2026-12-23)

- `privacy.html` and `service.html`: two static pages with no script, built as
  extra Vite inputs and served by GitHub Pages at `/privacy` and `/service`.
  Those two addresses are registered on the Google sign-in screen, so do not
  rename the files.
- The sign-in screen links to both (`footerLinks` in `src/ui/parts.js`) and
  names the app, and the page title is the app's name when there is a backend.
- Both pages describe what the app does today. **Update them in the same task
  as any change to what is collected, stored or shared**: video storage
  (Sprint 3) and AI review (Sprint 4) each need a new paragraph and a new date
  before they go live.
- They name no person and give no email address; contact goes through the head
  coach and the support address Google shows.
- Tests: `tests/e2e/pages.spec.js`, and the first test in `tests/e2e/signin.spec.js`.

## Known limits of Sprint 1

- One team and one player per signed-in adult in the app. The backend already
  returns every team and player a person may use; the switcher comes with the
  roster in Sprint 5.
- Invites can be issued only through the API. The screen comes in Sprint 5.
- Clip files and the review are still the demo versions and stay on the device.
- The sign-in routes are not rate-limited (Sprint 9).
- Sessions last 30 days and are not extended by use.
- The app shows data only when online; the offline shell is Sprint 2.
- The ID token's claims are checked but not its signature. That is sound here
  because the token comes straight from Google's token endpoint in answer to
  the client secret; revisit if tokens ever arrive any other way.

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
- Collections live under `lab/demo/` in demo mode and under
  `v1/teams/<team>/players/<player>/docs/` when signed in (`P()` and `setScope()`
  in `src/store/services.js`).
- The phone tests need the two test builds first: `npm run build:demo` and
  `npm run build:team`. `npm run check` does it all in order.
- Ports used by the tests: 4173 (demo build), 4174 (signed-in build), 8788 (local
  Worker), 8789 (test-only reset and seed commands).
- `miniflare` and `wrangler` are pinned to exact versions. Miniflare decides
  which compatibility dates the local Worker can use.
- localStorage keys: `cpz-demo-db`, `cpz-pend` (demo), `cpz-pend:<team>:<player>` (signed in), `cpz-session`, `cpz-mode`, `cpz-live`. sessionStorage: `cpz-verifier`, `cpz-invite`.

## Process change carried into Sprint 1

Run the parity or contract suite against the thing being replaced **before**
replacing it. It found a real bug in Sprint 0 that reading the code had missed.

## Process change carried into Sprint 2

Break each rule on purpose before trusting its test. In Sprint 1 eight security
rules were each removed in turn (guardian check, team check, access check,
verifier, verified email, session expiry, return address, owner-only set-up) and
the suite failed every time. Do the same for the import's count and mapping
checks in Sprint 2.
