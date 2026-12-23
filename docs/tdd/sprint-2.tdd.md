# Test record: Sprint 2 — Migration and cutover

Plan: [../plans/sprint-2.plan.md](../plans/sprint-2.plan.md). Date: 2026-12-23.

## Order of work

1. Tests written first and seen to fail: `tests/unit/backup.test.js`,
   `tests/unit/diamond.test.js`, `tests/unit/offline.test.js` (the modules did
   not exist).
2. The modules, then the screens, then the phone tests in
   `tests/e2e/cutover.spec.js` against the real Worker code running locally.
3. Each import rule removed on purpose, one at a time. Every removal failed
   at least one test:

| Rule removed | Tests that failed |
| --- | --- |
| Old review key mapped to `tellPlayer` | 2 |
| An empty clip with no file is left out | 3 |
| A record must have an id the server accepts | 2 |
| A record over the server's size limit is refused | 1 |
| File fields are dropped from a clip that comes over | 1 |
| An empty backup is refused | 1 |

## What the tests cover

| Acceptance check | Where |
| --- | --- |
| Counts for every collection, 49 videos included; key mapping; left-out clips; refusals in plain sentences | `tests/unit/backup.test.js` (17 tests) |
| Import on a phone: counts on screen, counts in the database, second run changes nothing, data still there after a reload | `cutover.spec.js`, first test |
| A file that is not a backup is refused and nothing is sent | `cutover.spec.js` |
| `runnerStop` for 1, 2, 4, 5 and 8 items; rest day; odd input | `tests/unit/diamond.test.js` |
| Ticking moves the runner, saves, survives a reload, scores the run, and unticking moves it back with no message | `cutover.spec.js` |
| Device copy: shown when offline, replaced when back online, follows saves and deletes, never crosses accounts, cleared on sign-out, survives blocked storage | `tests/unit/offline.test.js` (8 tests) |
| Manifest, icons, service worker; the app opens with the network off, shows its last data, takes a tick, and sends it on reconnect | `cutover.spec.js` |
| A phone that has seen the account opens offline; one that has not says so; sign-out leaves nothing behind | `tests/e2e/signin.spec.js` |
| Every converted screen: tap targets of 44px or more, no text under 12px, only the two design fonts, no red, no sideways scroll, at 390px and on a desktop window | `cutover.spec.js`, last test |

## Found by the tests

- The service worker saved the site's files and served none of the scripts or
  styles offline (the cache honored the server's `Vary` header). Fixed in
  `src/sw.js`.
- The current tab had never been marked `aria-current="page"`.
- Short chips were 40px wide.

## Looked at

Screenshots of Today, Workouts, Drills, Videos, Progress (week, goals, clips),
a workout detail, the workout editor, Settings, Player mode and a desktop
window were taken with `CPZ_SHOTS` after the last change and looked at.

## Not covered here

- Safari on an iPhone. The phone tests run in Chromium at phone size.
- A real backup file from the old app. The tests use a made-up backup in the
  same shape (49 videos, a clip with no notes, a review under the old key).

## Checklist for the head coach, on a phone

1. Open the site, sign in, and set up the team.
2. In the old app: Settings, then Full backup (.json). Save the file.
3. In the new app: Settings, then "Bring in a Baseball Lab backup". Choose the
   file. Check the counts (49 videos), then bring it in. The screen should end
   with "All … records are in".
4. Open each tab. Videos should list 49.
5. Plan a workout for today with three or four drills. On Today, tick each
   drill and watch the runner. Finish them all: "Run scored!".
6. Add the app to the home screen (Share, then Add to Home Screen) and open it
   from there.
7. Turn on airplane mode and open the app. It should open, show the offline
   tag, and still show your records. Log a workout. Turn airplane mode off:
   the tag goes away and the badge returns to "All saved".
8. Switch to Player mode and back.
9. Export the workouts (.csv) and the full backup (.json).
