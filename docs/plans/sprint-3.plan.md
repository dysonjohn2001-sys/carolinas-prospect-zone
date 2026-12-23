# Plan: Sprint 3 — Video up to 700 MB

**Source**: Carolinas Prospect Zone software design specification, sprint plan, row 3, and the section "Video uploads up to 700 MB"
**Complexity**: Large
**Cycle**: plan → test → implement → review → verify → remember → improve
**Confirmed by the head coach on 2026-12-23**, including one change from the spec (below).

## Summary

A clip of up to 700 MB uploads whole, in resumable 10 MiB parts, to one private
Cloudflare R2 bucket. The phone also makes a small 720p copy with sound and a
still frame. Clips play through one-hour links. Storage is a shared 9 GB pool
with clear rules, so nothing is ever billed.

## Changed from the spec

| The spec says | What is built | Why |
| --- | --- | --- |
| The phone sends parts straight to R2 with links signed by a function | Parts pass through the Worker into R2 (the Worker's bucket binding) | No storage keys to create, store or rotate, and no bucket CORS rules. Same limits and privacy. Cloudflare documents this route; a 10 MiB part is well inside the free plan's request size. |
| Playback links are signed | A random one-hour token, stored only as a hash | Nothing to sign with means no signing secret. A link can be revoked by deleting its row. |
| Mark start and end before uploading | Not in this sprint | The marks are set when a clip is reviewed. The whole file uploads either way. |

## Requirements

1. **A parent or guardian agrees first**, per player, in the app. The privacy
   page already promises this. Coaches cannot agree for someone else's child.
   Taking it back deletes that player's stored files.
2. Limits, enforced by the server: 700 MB for an original, 32 MB for a
   playback copy, a poster or a photo; 10 MiB parts; MP4, MOV or WebM.
3. An upload survives a pause, a dropped connection and a reload. Parts that
   arrived are never asked for again.
4. Who can reach a file is the same rule as for records (`canUsePlayer`): the
   team's coaches and that player's own guardians. A second family gets nothing.
5. The pool: 9 GB in all, 6 GB of it for originals. An original lives up to 60
   days. When the originals' share is full the oldest unstarred one is removed;
   its small copy and reviews stay. Up to 5 stars per player. When nothing can
   be removed the upload is refused in words.
6. A daily timer retires old originals, clears uploads abandoned for 7 days,
   drops expired links and sign-in leftovers, and writes a weekly backup of
   the team's records into the bucket (8 kept).
7. The head coach and coaches see a storage meter with warnings at 70% and 90%.
8. Every new screen follows UIDESIGN.md. The privacy page and the terms are
   updated in the same pull request.

## Design

| Part | Where | Job |
| --- | --- | --- |
| Tables | `api/migrations/0002_files.sql` | `files`, `file_parts`, `play_links`, `consents`, `kept_values` |
| Routes | `api/src/files.js` | Start, parts, state, complete, link, star, delete, consent, storage meter, `/play/:token`, housekeeping |
| Upload client | `src/store/file-store.js` | Parts three at a time, retry with a growing wait, pause, resume, cancel, progress, play links |
| Small copy | `src/video/playback.js` | The browser's encoder (through the `mediabunny` library, loaded only when needed), then a recorder with sound, then nothing |
| Screens | `src/views/clips.js`, `settings.js`, `progress.js` | Consent, progress card, unfinished-upload card, file notes on a clip, storage meter |

How a clip is stored:

| Picked file | Stored as | Kept |
| --- | --- | --- |
| Photo up to 32 MB | `photo` | Until deleted |
| Video up to 30 MB | `playback` (it is its own small copy) and a `poster` | Until deleted |
| Video over 30 MB, up to 700 MB | `original`, then a `playback` copy made on the phone, and a `poster` | Original up to 60 days; the rest until deleted |

Capacity: 10 GB free holds 14 full-size originals. The app's own cap is 9 GB:
3 GB for small copies and backups (about 300 clips at 10 MB), 6 GB for
originals (8 files of 700 MB, or about 60 of 100 MB).

## Acceptance checks (written before any code)

- [ ] 701 MB is refused before a byte is sent, by the phone and by the server; 700 MB is accepted in 70 parts.
- [ ] Parts in any order; a wrong-sized part is refused; completing early is refused; the bytes that play back are the bytes that were sent.
- [ ] Two-family matrix on every file route, the consent route and the meter. Zero cross-family reads or writes.
- [ ] No upload without a guardian's yes; a coach cannot give it; taking it back deletes that player's files and nobody else's.
- [ ] A link works for an hour and then does not; the database holds only its hash.
- [ ] A full originals share removes the oldest unstarred original and keeps its small copy; all starred means a refusal in words.
- [ ] The timer: past-60-day originals go, starred ones stay, week-old unfinished uploads go, one backup a week.
- [ ] Each access and limit rule is removed on purpose once and a test fails.
- [ ] On a phone-size browser: upload, pause, resume, a dropped connection, a reload mid-upload, cancel, play, star, delete, the meter.
- [ ] A clip over 30 MB gets a small copy that plays with sound and is 1280 pixels or less on its long side.
- [ ] A 699 MB file uploads whole (run by hand; it needs about 2 GB of memory).
- [ ] `npm run check` is green locally and in CI.

## Risks

| Risk | Mitigation |
| --- | --- |
| R2 is not turned on for the account yet | Everything is built and tested against a local bucket. The Worker answers "Video storage isn't turned on yet" until the bucket exists. |
| Making the small copy differs by phone | Two ways plus a fallback to the original. The head coach's iPhone is the real test. |
| A phone locks mid-upload | The screen is kept awake where the browser allows; otherwise the upload pauses itself and resumes on a tap or when the connection returns. |
| The weekly backup outgrows the free plan's CPU time | It is one JSON file of a single team's records. The meter shows the date of the last backup, so a missed one is visible. |
| The free pool fills | Automatic removal of the oldest unstarred original; a meter; a refusal in words. Paid storage can be added later if the team ever wants it. |
