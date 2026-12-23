# Plan: Sprint 1 — Backend and sign-in

**Source**: Carolinas Prospect Zone software design specification, sprint plan, row 1
**Complexity**: Large
**Cycle**: plan → test → implement → review → verify → remember → improve
**Changed on 2026-12-23**: the backend is Cloudflare (a Worker and a D1 database), not Supabase.

## Summary

Give the app a real backend and a sign-in. A Cloudflare Worker is the only thing
the browser talks to. It signs adults in with Google, keeps sessions, checks who
may see which player, and stores the six existing collections in a D1 database.
The screens keep calling the same store interface; a new adapter sends those
calls to the Worker. The deployed site stays in demo mode until the Worker's
address is filled in, so nothing changes for a visitor until the backend is live.

## Why Cloudflare

| | Cloudflare Worker + D1 | Supabase (first plan) |
| --- | --- | --- |
| Accounts | one; video (Sprint 3) uses the same account | two |
| Free project pauses when idle | no | yes, after a quiet week; needed a scheduled ping |
| Restore window on the free plan | 7 days, point in time | none |
| Sign-in | written here, tested here | built in |
| Who-sees-what rules | one function in the Worker, tested on every build | database policies |

Cost of the change: sign-in and access checks are our code. They sit in two
small modules, every route goes through them, and the access matrix test runs
two made-up families against every route on every build.

## Requirements

1. Adults sign in with Google. No passwords, no emailed codes, no player accounts.
2. A signed-in adult who is not on a team sees nothing but a "not on a team yet" screen.
3. Coaches read and write every player on their team. A parent reads and writes
   only the players they are a guardian of.
4. The six collections (workouts, drills, videos, goals, journal, meta) are
   stored per team and player with the same record shapes as today.
5. The screens do not change how they save. `tests/contract/store-contract.js`
   passes on the mock store and on the new adapter.
6. No secret, name, email or team data in the repository. The Worker's address is
   the only backend value in source, and it is public by nature.
7. New screens follow `UIDESIGN.md` (Diamond): sign-in, first-time team set-up,
   invite landing, not-on-a-team, and their loading, error and offline states.

## Design

### Parts

| Part | Where | Job |
| --- | --- | --- |
| Worker | `api/src/` | Routes, CORS, Google sign-in, sessions, access checks, documents |
| Database | `api/migrations/` | D1 (SQLite) tables, applied by `wrangler d1 migrations apply` |
| Adapter | `src/store/api-store.js` | `collection().doc().set/delete/onSnapshot` over `fetch` |
| Session | `src/auth/session.js` | Start sign-in, finish it, keep the token, sign out |
| Gate | `src/views/gate.js` | The screens shown before the app opens |

### Sign-in flow

1. The app makes a random verifier, keeps it in this tab, and sends its SHA-256
   hash to `GET /auth/google/start`. The Worker stores a single-use state row and
   redirects to Google.
2. Google returns to `GET /auth/google/callback`. The Worker checks the state,
   swaps the code for an ID token at Google's token endpoint using the client
   secret, and checks issuer, audience, expiry and `email_verified`.
3. The Worker creates or updates the user and redirects back to the app with a
   single-use login code that lasts two minutes.
4. The app posts the code and its verifier to `POST /auth/exchange` and gets a
   session token. A code without the matching verifier is worthless, so a leaked
   address cannot sign anyone in and a sign-in started elsewhere cannot be
   finished here.
5. The token is random, stored only as a SHA-256 hash in D1, lasts 30 days and can
   be revoked. The app sends it as `Authorization: Bearer`. No cookies are used,
   because the site and the Worker live on different domains.

### Tables

`users`, `sessions`, `auth_states`, `login_codes`, `teams`, `team_members`
(head_coach, coach, parent), `players`, `guardians`, `invites`, `docs`.

`docs` holds the six collections as JSON, keyed by team, player, collection and
the device-made id. This keeps today's record shapes exactly, which makes the
Sprint 2 import a one-to-one copy. Tables with real columns arrive with the
features that need to query them (stats, pitch log, assignments).

### Who can do what

| Caller | Player documents | Team set-up, invites |
| --- | --- | --- |
| Head coach | every player on the team | yes |
| Coach | every player on the team | no |
| Parent | own players only | no |
| Signed in, not on the team | nothing (403) | nothing |
| Not signed in | nothing (401) | nothing |

One function, `canUsePlayer(user, team, player)`, decides. Every document route
calls it. A denied caller gets the same answer whether or not the team exists.

### First team

The head coach's Google address is stored as a Worker secret, `OWNER_EMAIL`, in
the Cloudflare dashboard. When that account signs in and no team exists, the app
shows the set-up screen (team name, first player's first name and last initial).
Nobody else can create a team. Coaches and parents join by invite code; the
screen for issuing invites comes with the roster in Sprint 5, the API and the
landing screen are built now.

### Modes

- No Worker address at build time: demo mode, exactly as Sprint 0.
- Worker address set: the sign-in screen comes first. `?demo` still opens the demo.
- Clip files and the sample review stay on the device in this sprint. Video
  storage is Sprint 3 and the real AI review is Sprint 4.

## Acceptance checks (written before any code)

- [ ] The contract suite passes on the mock store and on the adapter talking to
      the real Worker code running locally.
- [ ] Access matrix: head coach, coach, parent A, parent B, a signed-in stranger
      and a signed-out caller against every route. Zero cross-family reads or writes.
- [ ] Sign-in: a wrong state, a reused code, a wrong verifier, an unverified
      Google email and an expired session are all refused.
- [ ] Only the owner account can set up the first team, and only once.
- [ ] Browser test at phone size: sign in through a stand-in Google, set up a
      team, add, edit and delete in a tab, reload and see the data, sign out.
- [ ] A second account signs in and sees the not-on-a-team screen and no data.
- [ ] The demo build is unchanged: its 29 phone tests still pass and it still
      makes no request outside its own origin.
- [ ] UIDESIGN section 10 checklist passes for each new screen.
- [ ] App shell stays under 300 KB compressed. Name scan clean.
- [ ] On the live site: the head coach signs in and can add, edit and delete in
      every tab. (Needs the Cloudflare account and the Google sign-in client.)

## Patterns to mirror

| Category | Source | Pattern |
| --- | --- | --- |
| Store interface | `src/store/mock-store.js` | same three calls, copies in and out, snapshots through `queueMicrotask` |
| Saving | `src/store/writes.js` | unchanged; the adapter rejects with an `Error` that has a `code` |
| Screens | `src/ui/parts.js` | functions that return escaped HTML; classes `cz-*` under `.cz` |
| Clicks | `src/app/events.js` | one dispatcher keyed on `data-act` |
| Tests | `tests/unit`, `tests/e2e` | Vitest for units, Playwright at phone size, stable locators |

## Tasks

1. **Tests first**: Worker tests (sign-in, sessions, set-up, invites, access
   matrix, documents) against the Worker in Miniflare; the contract suite against
   the adapter; a phone-size sign-in flow.
2. **Worker**: migration, routes, sign-in, access, documents.
3. **App**: adapter, session, gate screens, start-up switch, sign-out in Settings.
4. **Build and deploy**: second build for the signed-in phone tests; a deploy
   job for the Worker that runs only when the Cloudflare secrets exist.
5. **Docs**: set-up steps, HANDOFF, UIDESIGN (new parts: text link, field,
   notice card, loading block).

## What is not in this sprint

- Importing the old data and the cutover (Sprint 2).
- Video storage (Sprint 3) and the server-side AI review (Sprint 4).
- Roster screens and the screen that issues invites (Sprint 5).
- A scheduled ping. Cloudflare does not pause idle projects, so it is not needed.
- A weekly backup job. D1 keeps 7 days of point-in-time restore; the off-site
  backup moves to Sprint 3, when the storage bucket exists.

## Risks

| Risk | Likelihood | Response |
| --- | --- | --- |
| A mistake in our own access check exposes a player | Low | One decision function; matrix test on every build; security review in this sprint and in Sprints 5 and 9 |
| A session token is stolen from the browser | Low | Strict content security policy, escaped output, revocable 30-day tokens, sign-out deletes the session |
| Free limits (100,000 requests a day; 5 million rows read a day) | Low | A team of 25 adults uses a small fraction; the adapter refreshes on focus, not on a fast timer |
| Google consent screen left in "Testing" | Medium | Set-up steps say to publish it; basic sign-in needs no review |
