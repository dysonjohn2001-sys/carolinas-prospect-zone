# Plan: Sprint 2 — Migration and cutover

**Source**: Carolinas Prospect Zone software design specification, sprint plan, row 2
**Complexity**: Medium
**Cycle**: plan → test → implement → review → verify → remember → improve
**Confirmed by the head coach on 2026-12-23**: build Sprints 2 and 3; keep the five tabs; the two old clips are re-uploaded from the phone after Sprint 3.

## Summary

Bring the old single-family app's records into the team app, move every screen
onto the Diamond design, and make the app installable with an offline shell.
After this sprint the new app does everything the old one did, and the old one
is kept only as a backup.

## Requirements

1. A coach can bring in the old app's full JSON backup from inside the app. The
   screen shows the counts before and after, and running it twice changes nothing.
2. Record shapes are unchanged. Two things are mapped on the way in: a saved
   review's "what to tell the player" key becomes `tellPlayer`, and a clip
   record whose file cannot come along is carried over only if it has notes or
   a review (without its file reference); an empty one is left out and counted.
3. The five tabs, the Player view, the sheets and the editors use the Diamond
   tokens only. Today shows the diamond (UIDESIGN.md section 5), driven by the
   drills in today's planned workout.
4. The bottom bar keeps five places for now (the head coach's decision). This
   is a recorded exception to the "3 or 4 places" rule and ends in Sprint 5.
5. The app can be added to a phone's home screen, opens without a connection,
   shows the last data it saw, and sends queued saves when the connection returns.
6. Exports work signed in and are named `prospect-zone-…`.
7. Every item in the old app's "complete and tested" list has a phone-size test
   or an existing one that still passes.

## Design

### Import

| Step | Where | What |
| --- | --- | --- |
| Read | `src/core/backup.js` `planImport(text)` | Parse, validate, map, count. Pure; no network. |
| Send | `src/views/import.js` | One `PUT` per record through the existing document route, in order, with a count as it goes. |
| Check | same | Read each collection back from the server and compare counts with the plan. |

No new Worker route: the existing document route already checks who may write
to the player, and a device-made id makes every write a replace, so a second
run cannot duplicate. The old review key is matched by pattern (`tell` followed
by a capital, other than `tellPlayer`), so no personal name appears in source.

### Screens

The old class names stay in the markup and are restyled from the tokens in
`src/styles/app.css`. The page header and the nav bar are the shared parts.
Today is rebuilt from parts: hero panel with the diamond, check rows for
today's drills, stat tiles, cards. New parts: hero panel, diamond, stat tile,
tag, icon button. The design is light only; the old dark mode is removed.

### Install and offline

- `manifest.webmanifest` and icons (drawn from the tokens by a script).
- `sw.js`, written at build time with the list of built files. It serves the
  app's own files cache-first and never touches requests to the backend.
- The store adapter keeps the last answer for each collection in
  `localStorage`, keyed by team and player. With no connection a listener gets
  that copy, marked as from cache, and the offline tag shows.
- The last "who am I" answer is kept the same way so the app can open offline.
  It is cleared on sign-out and when the server says the session has ended.

## Acceptance checks (written before any code)

- [ ] `planImport` on a sample backup gives 49 videos and the right count for
      every collection; the old review key is mapped; a clip with no notes and
      no review is left out and reported; a broken file is refused with a
      sentence, not a stack.
- [ ] Each import rule is removed on purpose once and its test fails.
- [ ] Importing twice leaves the same counts (phone test against the local Worker).
- [ ] `runnerStop` matches UIDESIGN.md section 5 for 0..n of 4 and 5 items, and
      a rest day shows no runner.
- [ ] Ticking a drill on Today moves the runner and saves the workout.
- [ ] With the network cut after one load, a reload still opens the app, shows
      the same records and the offline tag; a save made offline is sent on reconnect.
- [ ] One account's cached data is never shown to another account.
- [ ] The built site has a manifest, icons and a service worker; no request
      leaves the app's origin except to the backend.
- [ ] No raw color values in `src/styles/app.css`; no red; nothing under 12px.
- [ ] Every screen checked at 390px and on a desktop window, by screenshot.
- [ ] `npm run check` is green locally and in CI on the branch.

## Risks

| Risk | Mitigation |
| --- | --- |
| The restyle breaks a flow | The 29 demo flows and 7 signed-in flows run unchanged first. |
| A service worker serves a stale app after a deploy | File names are hashed; the page itself is fetched network-first. |
| Cached data outlives a sign-out | Cache keys carry team and player; sign-out clears them; tested. |
| The old backup has a shape the code has not seen | The import shows what it will do before it does it, and refuses what it cannot read. |
