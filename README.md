# Carolinas Prospect Zone

A phone-first baseball training app for a youth team: plan and log workouts,
keep a drill library and training-video links, set goals, see weekly progress,
and review practice clips.

**Status: Sprint 3 of 10.** With a backend address the site opens on a sign-in
screen and a team's data lives with the team; without one, or with `?demo` in
the address, it runs in **demo mode** and everything stays in your own browser.
It can be added to a phone's home screen and opens without a connection.

## What works today

- Today (with the diamond: each finished drill moves a runner a base), Workouts, Drills, Videos and Progress, plus Player mode
- Bringing in a full backup from the old single-family app
- Plan, start and finish a workout; quick log; weekly target and streaks
- Drill library with search and filters
- Training-video links with duplicate detection and batch import
- Goals with weekly progress
- Clip upload, playback, side-by-side compare. Signed in, a clip of up to 700 MB goes to the team's private storage in resumable parts, after a parent or guardian agrees; the phone makes a small copy with sound
- A review screen that shows a **sample** review (the AI coach arrives in Sprint 4)
- CSV and JSON exports

## Run it

Requires Node 22 or newer.

```bash
npm ci
npm run dev             # local site with live reload (add ?demo to the address for demo mode)
npm run build           # production build into dist/, using the backend in app.config.json
npm run build:demo      # demo-only build for the phone tests
npm run build:team      # build that talks to the local test backend
npm run preview         # serve the demo test build on http://localhost:4173
```

## Test it

```bash
npm run lint         # includes no-undef, which guards the module split
npm run scan:names   # fails if a denied name appears in any file
npm test             # unit tests, and the backend Worker running locally (Vitest + Miniflare)
npx playwright install chromium   # once
npm run test:e2e     # phone-size browser tests: demo mode, and signed in against the local backend
npm run check        # all of the above, in order
```

Every push runs the same checks in GitHub Actions. A push to `main` that passes
is deployed to GitHub Pages.

## Layout

| Path | Holds |
| --- | --- |
| `index.html` | Page shell, navigation, sheet container |
| `src/main.js` | Start-up |
| `src/core/` | Dates, escaping, link parsing, stats, CSV, sheets, forms |
| `src/store/` | Service slots, mock store, pending-write queue, demo services |
| `src/views/` | Home, workouts, drills, videos, progress, player and their editors |
| `src/video/` | On-device shrink, frame grabs, clip file addresses |
| `src/coach/` | Review screen, result rendering, output sanitizer. No prompt text. |
| `src/app/` | Click dispatcher |
| `src/ui/` | Shared parts of the new "Diamond" design (header, chip, card, check row, primary button, nav bar) and their gallery |
| `src/styles/` | `tokens.css` (design tokens and fonts), `parts.css` (shared parts), `app.css` (screens not yet converted) |
| `parts.html` | Parts gallery: every shared part on one page |
| `tests/unit/` | Unit tests |
| `tests/contract/` | Store contract: the behavior any store must match |
| `tests/e2e/` | Phone-size browser flows |
| `scripts/` | Name scan |
| `docs/plans/` | Sprint plans |

## Rules for this repository

This repository is public and the app is used by children's families.

1. **No personal data, ever.** No player, parent or team names, no ages, no
   photos or clips of real players, no rosters, no stats exports. The name scan
   enforces part of this; the rest is on whoever commits.
2. **No secrets.** Keys for storage or AI live only in server-side secrets.
3. **No backups or exports.** They hold real data. `.gitignore` blocks the
   usual file names; do not work around it.
4. **Escape everything shown on screen** with `esc()`, allow only `https` links
   through `safeHref()`, and pass AI output through `cleanResult()`.
5. **Tests first.** Add or change a test before the code.

To add a name to the scan's deny-list without writing it down in the repository:

```bash
printf 'the name\n' | node scripts/name-scan.mjs --add
```

See [HANDOFF.md](HANDOFF.md) for current goals, past failures and fixes, and
[docs/plans/](docs/plans/) for each sprint's plan.

## Privacy and terms

`privacy.html` and `service.html` are plain pages served at `/privacy` and
`/service`. Keep them true: change them in the same commit as any change to
what the app collects, stores or shares.

## Backend

`api/` holds the backend: one Cloudflare Worker in front of one D1 database. It
signs adults in with Google, decides who may see which player, and stores the
app's records. The app talks to it only when `app.config.json` names its
address; with an empty address, or with `?demo` in the address bar, the app runs
entirely in the browser on sample data.

Set-up steps, the values the Worker needs and the free-plan limits are in
[docs/setup/backend.md](docs/setup/backend.md). No secret is kept in this
repository.

## License

No license is granted. All rights reserved by the repository owner.
