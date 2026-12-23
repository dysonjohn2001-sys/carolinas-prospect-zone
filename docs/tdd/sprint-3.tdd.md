# Test record: Sprint 3 — Video up to 700 MB

Plan: [../plans/sprint-3.plan.md](../plans/sprint-3.plan.md). Date: 2026-12-23.

## Order of work

1. The tables and the Worker's file routes, with `tests/api/files.test.js`
   run against the real Worker code, a local database and a local bucket.
2. Each access and limit rule removed on purpose, one at a time (table below).
3. The upload client with `tests/unit/file-store.test.js` against a stand-in
   server, then the screens, then `tests/e2e/upload.spec.js` on a phone-size
   browser against the local Worker.
4. Guardian consent added when the privacy page was re-read before changing
   it: the live page already promised it. Server rule first, then the screen.

## Rules removed on purpose

Every removal failed at least one test.

| Rule removed | Tests that failed |
| --- | --- |
| `canUsePlayer` on the file routes | 3 |
| A file is looked up within its team and player | 1 |
| A play link expires | 2 |
| A part must be the expected size | 5 |
| The size limit for the kind of file | 3 |
| A starred original is not removed to make room | 1 |
| The storage meter is for coaches | 1 |
| A starred original is not retired at 60 days | 1 |
| Only the hash of a link's token is stored | 5 |
| The whole pool has a ceiling | 1 |
| No upload without a guardian's yes | 3 |
| Only a guardian can say yes or no | 1 |
| Taking the yes back deletes the files | 10 |
| The pool's ceiling in the one-statement check | 5 |
| The full-size share's ceiling in the one-statement check | 6 |
| Backups count against the ceiling | 1 |
| Uploads are refused while storage is locked | 2 |
| The nightly check locks at the lock line | 2 |
| The nightly check removes an object nobody owns | 1 |
| The month's ceiling on write operations | 1 |
| Each part is counted as a write operation | 1 |

## What the tests cover

| Acceptance check | Where |
| --- | --- |
| 701 MB refused before a byte is sent; 700 MB accepted in 70 parts of 10 MiB | `files.test.js`; `upload.spec.js` (the phone refuses it and sends nothing) |
| Parts in any order, wrong size refused, early finish refused, same bytes back (SHA-256), ranges, 416 | `files.test.js` |
| Two families, a coach, a stranger, a signed-out caller and a second team against every file route, the consent route and the meter | `files.test.js` |
| Consent: nothing stored without it; a coach cannot give it; taking it back deletes that player's files only | `files.test.js`; `upload.spec.js` |
| Links: one hour, hash only, a made-up one never works | `files.test.js` |
| Pool: oldest unstarred original removed, small copy kept, all starred refused in words, an unfinished upload holds its room | `files.test.js` (a 25 MiB originals share inside a 40 MiB pool) |
| Never reaching the free 10 GB: the real ceilings (8, 5 and 9 billion bytes); six uploads at once cannot overshoot; the nightly check measures the bucket, removes an unowned object, counts backups, locks and unlocks; write operations counted and capped | `files.test.js`, "never reaching the free 10 GB" (5 tests) |
| Daily timer: retire, clear, one backup a week, backup has no sessions or link tokens | `files.test.js` |
| Upload client: three at a time, retry, self-pause on a dead connection, pause, resume, resume after a reload, wrong file refused, cancel | `file-store.test.js` (12 tests) |
| On a phone: store, play from a link, delete; pause; a connection cut for a few seconds; a reload mid-upload and finishing from the same file; cancel; star; the meter | `upload.spec.js` |
| A 1080p clip over 30 MB with a tone gets a small copy under 30 MB, 1280 pixels or less, that plays with decoded audio | `upload.spec.js` (needs `ffmpeg`; skipped without it) |
| A 699 MB file uploads whole | `upload.spec.js` with `CPZ_BIG=1`. Run once on 2026-12-23: 70 parts, 39 seconds to a local bucket |

Totals after this sprint: 219 unit and Worker tests, 60 phone-size browser
tests and 1 that runs only with `CPZ_BIG=1`. In CI 59 phone tests run: the
runner has no `ffmpeg`, so the sound test is skipped there.

## Looked at

Screenshots of the paused upload card, a clip with its file notes, and the
storage meter in Settings were taken with `CPZ_SHOTS` and looked at.

## Not covered here

- **An iPhone.** Everything ran in desktop Chrome at phone size. Safari makes
  the small copy with different codecs, hands over files differently, and
  pauses pages in the background.
- **Real R2.** The bucket in the tests is Miniflare's local one. R2 is not
  turned on for the account yet.
- **A slow or metered connection.** The tests slow each part by a fraction of
  a second and cut the connection for a few seconds.
- **The recorder path for the small copy.** Chrome takes the encoder path, so
  the fallback that records the clip with its sound has not been run by a test.

## Checklist for the head coach, on a phone

Before these, R2 has to be on and the bucket made (see
[../setup/backend.md](../setup/backend.md)).

1. Progress, then Video coach, then "Add a clip without analysis". Pick a
   short clip. The app asks whether to store video of your player. Agree.
2. The clip saves. Open it: it plays, with sound.
3. Add a long clip (a few hundred MB) on Wi-Fi. Watch the megabytes count up.
   Tap Pause, then Resume.
4. Mid-upload, turn on airplane mode for ten seconds, then turn it off. The
   upload should carry on by itself, or after a tap on Resume.
5. Mid-upload, close the app. Open it again: Progress, Video coach shows "An
   upload didn't finish". Tap "Finish the upload", pick the same clip, save.
6. When it finishes, "Making the small copy" appears. Let it run. Open the
   clip: the small copy plays with sound; "Original quality" switches.
7. Tap "Star to keep it".
8. Settings: "Team video storage" shows how much is used, out of 8.0 GB, and
   says the free 10 GB is never reached.
9. Delete a clip. It is gone from the list.
