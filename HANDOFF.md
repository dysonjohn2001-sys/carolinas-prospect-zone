# HANDOFF

Read this before starting any task. Update it at the end of every task.

This file is public. Keep it to engineering facts. No names, no personal context.

Last updated: 2026-12-23 (Sprint 3 built: video storage up to 700 MB, guardian consent, storage pool)

## Current goals

1. Take the single-family training app to a team app in ten one-week sprints.
2. Keep the site deployable after every sprint.
3. **Sprint 2, migration and cutover, is built** (branch `sprint-2`). Left for
   the head coach, on a phone: set up the team, bring in the old backup from
   Settings, and run the checklist at the end of
   [docs/tdd/sprint-2.tdd.md](docs/tdd/sprint-2.tdd.md).
4. **Sprint 3, video up to 700 MB, is built** (branch `sprint-3`, stacked on
   `sprint-2`). It cannot go live until the account owner turns on R2 and the
   bucket `cpz-files-dev` exists ([docs/setup/backend.md](docs/setup/backend.md)).
   Until then the Worker answers "Video storage isn't turned on yet."
5. Next up: Sprint 4, AI coach on the server.

## Sprint status

| Sprint | Goal | Status |
| --- | --- | --- |
| 0 | Repository and deploy | Done. Live on GitHub Pages since 2026-12-22 |
| 1 | Backend and sign-in | Done. Merged and deployed 2026-12-23 |
| 2 | Migration and cutover | Built 2026-12-23. Waiting on the phone checklist |
| 3 | Video up to 700 MB | Built 2026-12-23. Waiting on R2 being turned on, then the phone checklist |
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

## What Sprint 2 shipped

Plan: [docs/plans/sprint-2.plan.md](docs/plans/sprint-2.plan.md). Evidence:
[docs/tdd/sprint-2.tdd.md](docs/tdd/sprint-2.tdd.md).

- **Backup import.** `src/core/backup.js` reads and maps the old app's full
  backup (pure, unit-tested); `src/views/import.js` is the "Bring in a backup"
  sheet under Settings for coaches. It sends each record through the existing
  document route and then counts what the server holds. Ids are kept, so a
  second run replaces and never doubles. No Worker change.
- **Every screen is in the Diamond design.** `src/styles/app.css` was rewritten
  from the tokens (no raw colors, no red, light only); the old class names stay
  in the markup. The header and nav bar in `index.html` are the shared parts.
  Today and Player mode are built from parts: hero panel, diamond, check rows,
  stat tiles. New parts in `src/ui/parts.js`: `diamond`, `heroPanel`,
  `statTile`, `tag`, `strip`, `iconButton`, `ICONS`.
- **The diamond.** `src/core/diamond.js`: `runnerStop` (where the runner
  stands), `todayProgress` (what counts today) and `tickItem` (ticking the last
  drill finishes the workout; unticking takes that back).
- **The bar has five places.** The head coach chose to keep five tabs until the
  Sprint 5 navigation map. `navBar()` still refuses a fifth place; the page
  shell carries the exception as the class `cz-nav--five`.
- **Install and offline.** `public/manifest.webmanifest`, icons drawn by
  `scripts/make-icons.mjs`, and a service worker written at build time from
  `src/sw.js` with the list of built files. It serves only the site's own
  files. The store adapter keeps each collection's last answer on the device
  (`src/store/last-seen.js`), keyed by team and player, and the last "who am I"
  answer is kept under `cpz-me`. Sign-out and an ended session clear both.
- Exports are named `prospect-zone-…`. The page title is the app's name in
  both modes.

## What Sprint 3 shipped

Plan: [docs/plans/sprint-3.plan.md](docs/plans/sprint-3.plan.md). Evidence:
[docs/tdd/sprint-3.tdd.md](docs/tdd/sprint-3.tdd.md).

- **Tables** (`api/migrations/0002_files.sql`): `files`, `file_parts`,
  `play_links`, `consents`, `kept_values`.
- **Routes** (`api/src/files.js`, listed at its top). Parts pass through the
  Worker into the bucket binding `FILES`; there are no storage keys anywhere.
  `/play/:token` serves bytes for a one-hour token stored only as a hash.
  `limits(env)` holds every number; a test may shrink them through variables.
- **Consent.** No file of a player is stored until one of that player's
  guardians agrees (`PUT …/consent`). Taking it back deletes that player's
  files. The upload screen asks; Settings shows it and can take it back.
- **The pool, and never reaching the free 10 GB.** Sizes are in the gigabytes
  Cloudflare bills in (1 GB = 1e9 bytes). 8 GB in all, 5 GB of it for
  originals. `makeRoom()` only frees room (oldest unstarred original first);
  the ceilings are enforced by **one conditional insert in `start()`**, so
  simultaneous uploads cannot overshoot. `audit()` runs nightly inside
  `housekeeping()`: it lists the bucket, removes objects no row owns, records
  the real size and the bytes that are not files (backups, counted against the
  pool), and sets or clears `storage_lock` at 9 GB. Write operations are
  counted per month in `kept_values` (`ops_a:YYYY-MM`) and stop at 500,000.
  Originals live 60 days; 5 stars a player. The plan's section "Staying under
  the free 10 GB" has the reasoning and Cloudflare's billing rules.
- **Daily timer** (`scheduled` in `api/src/index.js`, 08:17 UTC):
  `housekeeping()` retires originals, clears week-old unfinished uploads and
  expired links and sign-in rows, and writes a weekly JSON backup of the team's
  records to `backups/` in the bucket (8 kept).
- **Upload client** (`src/store/file-store.js`): the `assets` service when
  signed in. Three parts at a time, retry with a growing wait, self-pause,
  resume from what the server has, cancel. `src/auth/session.js` gained `put()`.
- **Small copy** (`src/video/playback.js`): the browser's encoder through
  `mediabunny` (a separate chunk, loaded only when a copy is made and kept out
  of the offline shell), then the recorder with sound, then nothing.
- **A clip record** may now carry `assetId` (the file as picked, or the only
  file), `playId` (small copy), `posterId`, `keepUntil`, `starred` and `src`
  (name, size and modified time, used to spot a repeat and to resume).
- The page's content security policy lets media and images load from the
  backend's address, where clips are played from.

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
| The service worker saved every file and still served none of the scripts or styles offline. A page asks for its scripts with an `Origin` header, the saved copies were fetched without one, and the cache honors the server's `Vary` header. Only a phone test with the network really off showed it. | The worker matches saved files by address alone (`ignoreVary`). | Test an offline feature with the network off, then look at which requests failed. A list of cached files proves nothing about whether they are served. |
| The current tab was never marked: the old code set `aria-current=""`, so no style or screen reader saw it. Hidden for two sprints because the old stylesheet matched the bare attribute. | `render()` sets `aria-current="page"` or removes it. The design test checks the current place's resolved colors. | Assert the attribute's value, not its presence. |
| Short chips ("1" to "7") came out 40px wide: the shared reset `.cz * { min-width: 0 }` loads after the app's styles and has the same weight as `.chip`. | The chip rule is `.cz .chip`. The design test measures every tap target on every screen. | A rule that must beat the shared reset needs two classes. |
| A class name on a new card (`today`) collided with the week strip's `.dot.today`. | Renamed to `todaycard`. | Search the stylesheet for a class name before using it. |
| With a device copy, "no connection" stopped meaning "Can't connect": a phone that has seen the account now opens from its copy. One old test described the old behavior. | Rewritten as two tests: a phone that has seen the account, and one that has not. | When a sprint changes what a state means, rewrite its test in the plan step, not when it fails. |
| The live privacy page promised that a guardian would be asked before a child's clip is stored, and the first build of Sprint 3 did not ask. It was caught only when the page was re-read to update it. | Consent is a server rule (`consents` table, checked in `start()`) with a screen in front of it. | Read the privacy page and the terms in the **plan** step of any sprint that changes what is collected or stored, and list their promises as requirements. |
| A test of "resume while still offline" hung: it asked to resume twice within one tick, and the second ask was ignored because the first had not failed yet. | The test waits for the second "no connection" report. | When a test drives a state machine, wait on the state it reports, not on a timer or on the last value seen. |
| A 64 MB test file finished uploading before the test could pause it, cut the connection and reload. | 128 MB, with each part slowed slightly. | Size a mid-flight test by counting the steps it needs, not by guessing. |
| The first storage ceiling was 9 "GB" counted as 9 × 1024³ bytes, which is 9.66 of the gigabytes Cloudflare bills in: a third of the headroom it claimed. Its check was also two steps (read the total, then insert), so two uploads starting together could both pass. | Ceilings are decimal and lower (8, 5, lock at 9), and one statement checks and takes the room. | State a limit in the unit of whoever enforces or bills it. A limit that is read and then acted on in two steps is not a limit under load. |
| Two Worker tests failed now and then with a broken connection: each sent a 10 MiB body to a route that refuses before reading it. | The refusal cases send a few bytes. | When a test expects an early refusal, send a small body. |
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

## Known limits of Sprint 3

- **R2 is not turned on.** Nothing here has run against real R2, only
  Miniflare's local bucket. That includes the nightly check: confirm on the
  first night that the bucket size it records matches the dashboard.
- R2 has no spending cap. The app's safeguards and a budget alert email are
  what stand between a fault and a charge.
- **Not run on an iPhone.** Making the small copy, picking a file from Photos
  and background behavior all differ in Safari.
- A web page cannot keep hold of a file across a reload, so finishing an
  interrupted upload means picking the same file again. The app says so.
- There are no start and end marks at upload time; marks are set at review.
- Progress counts whole parts (10 MiB steps).
- A clip's poster is stored and used as the video's still frame on the clip
  screen; the clip list shows no thumbnails yet.
- The recorder fallback for the small copy takes as long as the clip and only
  handles clips of three minutes or less. Longer clips play their original.
- When an original is removed for room, the clip's record is not rewritten;
  the app learns the file is gone when it next asks for a link.
- The weekly backup is one JSON file. If the team's records ever grow past
  what the free plan's CPU time allows, it will fail; the meter shows its date.
- The upload routes are not rate-limited (Sprint 9).
- Demo mode still keeps clips in the browser with the 32 MB cap and the silent
  shrink step.

## Known limits of Sprint 2

- Clip files do not come over in the import: a backup holds records, not files.
  A clip with notes or a review comes over without its file; one with neither
  is left out and counted on the import screen. Files arrive with Sprint 3.
- Player mode still shows milestone tiles ("5 workouts", "2 weeks on plan").
  The design allows no badges or streaks; they are drawn as plain tiles for
  now. Decide in Sprint 5 whether they stay.
- The new parts (hero panel, diamond, stat tile, tag, strip, icon button, and
  the four from Sprint 1) are not on the gallery page yet.
- Offline, the app shows what this device last saw and queues saves. It does
  not merge: if two devices change the same record, the later save wins.
- The browser's "install" prompt is not offered in the app; on an iPhone it is
  Share, then Add to Home Screen.
- `tests/e2e/cutover.spec.js` saves a picture of every screen when
  `CPZ_SHOTS=<folder>` is set. Look at them before review.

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
- `CPZ_BIG=1` adds the 699 MB upload to the phone tests. The sound test needs
  `ffmpeg` and is skipped without it. The CI runner has none, so in CI both are
  skipped (59 phone tests run); the sound test has only run locally, in Chrome.
- **Order for going live:** turn on R2 and make the bucket, apply migration
  `0002` and deploy the Worker, then merge the Sprint 3 pull request. If the
  site is merged first, adding a clip says "Video storage isn't turned on yet."
- Ports used by the tests: 4173 (demo build), 4174 (signed-in build), 8788 (local
  Worker), 8789 (test-only reset, seed and count commands).
- The signed-in test files share one backend, so that project runs one file at a
  time (`workers: 1` on `phone-team`). Shared steps are in `tests/e2e/team.js`.
- `miniflare` and `wrangler` are pinned to exact versions. Miniflare decides
  which compatibility dates the local Worker can use.
- localStorage keys: `cpz-demo-db`, `cpz-pend` (demo), `cpz-pend:<team>:<player>` (signed in), `cpz-session`, `cpz-me`, `cpz-seen:<team>:<player>:<collection path>`, `cpz-upload:<team>:<player>` (an unfinished upload), `cpz-mode`, `cpz-live`. sessionStorage: `cpz-verifier`, `cpz-invite`.

## Process change carried into Sprint 1

Run the parity or contract suite against the thing being replaced **before**
replacing it. It found a real bug in Sprint 0 that reading the code had missed.

## Process change carried into Sprint 2

Break each rule on purpose before trusting its test. In Sprint 1 eight security
rules were each removed in turn (guardian check, team check, access check,
verifier, verified email, session expiry, return address, owner-only set-up) and
the suite failed every time. Do the same for the import's count and mapping
checks in Sprint 2.

## Process change carried into Sprint 3

Test the failure, not the set-up. The offline shell had a passing check that
its files were saved and still served none of them. For uploads: cut the
connection in the middle and watch what the app does next, do not only check
that parts were recorded.

## Process change carried into Sprint 4

Read what the app has already promised before planning what it will do next.
The privacy page and the terms are requirements: Sprint 4 sends frames of a
child to an AI provider, and the page says a guardian is asked first.
