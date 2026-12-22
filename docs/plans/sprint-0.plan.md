# Plan: Sprint 0 — Repository and deploy

**Source**: Carolinas Prospect Zone software design specification, sprint plan, row 0
**Complexity**: Medium
**Cycle**: plan → test → implement → review → verify → remember → improve

## Summary

Move the existing single-file training app into a repository, split it into
modules with no change in behavior, take all personal data out of the source,
add a build with unit tests and phone-size browser tests, and deploy it to
GitHub Pages from GitHub Actions. The deployed site runs in demo mode on a mock
store. Nothing in this sprint talks to a server.

## Requirements

1. A repository holds the app. One HTML file becomes `index.html` plus modules
   under `src/core`, `src/store`, `src/views`, `src/video`, `src/coach`.
2. Behavior does not change. Screens, saves, the pending-write queue, exports,
   Player mode, clip upload and the review screen work as before.
3. No personal data in source or history: no player, parent or team names, no
   age, no position. The AI prompt text leaves the source completely.
4. The four host services the old page used are replaced behind small
   interfaces so the screens do not change:

   | Old host call | Sprint 0 replacement | Real implementation |
   | --- | --- | --- |
   | document store | mock store, same `collection().doc().set/delete/onSnapshot` | Sprint 1 |
   | file storage and playback | in-browser demo file store | Sprint 3 |
   | AI review | demo reviewer returning a labeled sample review | Sprint 4 |
   | file download | standard browser download | done here |

5. Build with Vite, unit tests with Vitest, phone flows with Playwright.
6. GitHub Actions runs lint, name scan, unit tests, build and phone tests, then
   deploys to Pages.
7. `HANDOFF.md` in the repository.

## Acceptance checks (written before any code)

- [ ] The Pages address loads the app in demo mode on a mock store.
- [ ] Unit and phone-size browser tests pass in the build.
- [ ] A name scan of the repository is clean.
- [ ] The same phone-flow suite passes against the old single file and against
      the new build (parity run, done locally because the old file never enters
      the repository).
- [ ] The built app shell is under 300 KB compressed.
- [ ] No request leaves the site's own origin on load.

## Patterns to mirror

| Category | Source | Pattern |
| --- | --- | --- |
| Naming | old script section comments | one module per section; names unchanged |
| Errors | `save()` | toast plus pending-write entry; "Saved" only after the store confirms |
| Data access | `db.collection(path).doc(id).set()` | kept as the store interface |
| Output safety | `esc()`, `safeHref()`, `cleanResult()` | escape every value, https links only, type-check and cap AI output |
| Tests | earlier session scripts | phone viewport, mock store, drive the real UI |

## Tasks

### 1. Tests first
- Phone flows that pass on the old file: boot, quick log, plan/start/finish,
  drills, videos and duplicates, batch import, goals, Player mode, failed save
  and retry, export, clip upload and review.
- Unit tests: week math in Eastern Time, link parsing and duplicate keys, rep
  totals, streaks, CSV export, review sanitizer, store contract.
- Name scan script with its own unit tests.

### 2. Split
- Mechanical split by section, driven by a parser so every cross-module
  reference becomes an import. No logic edits in this step.

### 3. Seams and clean-up
- Services module, mock store, demo file store, demo reviewer, browser download.
- Remove the prompt. Replace personal strings with neutral ones.
- Self-host fonts so the page makes no third-party request.

### 4. Build and deploy
- Vite config with a relative base so the site works at any Pages path.
- Workflow: test job, then Pages deploy on `main`.

### 5. Review, verify, remember, improve
- Code review and security pass.
- Parity run, name scan, bundle size.
- Update `HANDOFF.md`.

## Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| The split breaks behavior | Medium | Browser tests written first and run on both versions; parser-generated imports; lint `no-undef` |
| A name slips into the public repository | Medium | Name scan in the build; old file kept out of the repository and its history |
| Demo mode mistaken for real storage | Medium | Banner and settings text say data stays in this browser |
| Circular imports fail at load | Low | Only functions cross module cycles; state and constants load first |
| Free build minutes or Pages limits | Low | Public repository: Actions and Pages are free; site is a few hundred KB |

## Out of scope

Sign-in, the real database, 700 MB uploads, the server-side AI coach, team
features and the new name and colors. Those are Sprints 1 to 5.
