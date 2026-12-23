# Backend set-up

The app's backend is one Cloudflare Worker (`api/`) in front of one D1
database. This page lists what exists, what the Worker needs, and the steps
that only the account owner can do.

## What exists (development)

| Thing | Name |
| --- | --- |
| Worker | `cpz-api-dev`, at `https://cpz-api-dev.cpz-team.workers.dev` |
| D1 database | `cpz-dev` (id in `api/wrangler.jsonc`) |
| Tables | `api/migrations/0001_init.sql` |

## Values the Worker needs

All four are Worker secrets (Cloudflare dashboard → Workers & Pages →
`cpz-api-dev` → Settings → Variables and Secrets). None of them is ever written
in this repository.

| Name | What it is | Who sets it |
| --- | --- | --- |
| `APP_URLS` | The app's address, ending in `/`. More than one, separated by commas. | set |
| `OWNER_EMAIL` | The Google address of the head coach. Only this account can create the team. | set |
| `GOOGLE_CLIENT_ID` | From the Google sign-in client below. | account owner |
| `GOOGLE_CLIENT_SECRET` | From the Google sign-in client below. | account owner |

Until the two Google values are in place, the sign-in button leads to a page
that says "Sign-in is not set up yet."

## Google sign-in client (about ten minutes, once)

1. Open <https://console.cloud.google.com/> and sign in with the Google account
   that should own the sign-in screen. Create a project (any name).
2. Go to **Google Auth Platform** (search for it in the top bar) and press
   **Get started**.
   - App name: the name people will see on Google's sign-in screen.
   - Support email: your address.
   - Audience: **External**.
   - Contact email: your address. Agree and create.
3. **Audience** → **Publish app** → confirm. Sign-in asks only for name and
   email, so Google needs no review. If the app is left in "Testing", only
   listed test users can sign in and they are signed out every seven days.
4. **Clients** → **Create client**.
   - Application type: **Web application**.
   - Authorized redirect URIs → **Add URI**:
     `https://cpz-api-dev.cpz-team.workers.dev/auth/google/callback`
   - Leave "Authorized JavaScript origins" empty. Create.
5. Google shows a **Client ID** and a **Client secret**. Keep that window open.
6. In the Cloudflare dashboard open Workers & Pages → `cpz-api-dev` → Settings →
   Variables and Secrets → **Add**. Add two entries of type **Secret**:
   - `GOOGLE_CLIENT_ID` = the Client ID
   - `GOOGLE_CLIENT_SECRET` = the Client secret

   Press **Deploy** to save them.
7. Open the app, press **Sign in with Google**, and sign in as the head coach.
   The first screen asks for the team name and the first player.

The sign-in screen's branding asks for a privacy policy and terms of service.
They are `privacy.html` and `service.html` in this repository, served at
`/privacy` and `/service` under the app's address.

Treat the client secret like a password: it goes into the Cloudflare field and
nowhere else. Not into a chat, an email or this repository.

## Video storage (R2), once

Clips live in one private R2 bucket. R2's free tier is 10 GB of storage and
1 million write operations a month. Cloudflare asks for a payment method
before R2 can be turned on, and it has no spending cap, so the app keeps
itself under the free tier (below).

1. Cloudflare dashboard, then **R2 Object Storage**. Add a payment method and
   turn R2 on. Nothing is charged inside the free tier.
2. **Set a budget alert.** Billing, then Billable usage, then **Set Budget
   Alert**, with the smallest amount it accepts (for example $1). Cloudflare
   then emails the account owner if any spend at all is projected for the
   month. It is the one check that does not depend on this app's code.
3. Create a bucket named `cpz-files-dev` with the **Standard** storage class
   (the free tier does not cover Infrequent Access). Leave public access
   **off**. No CORS rules and no API tokens are needed: only the Worker
   reaches the bucket.
4. Deploy the Worker (below). Its configuration binds the bucket as `FILES`
   and sets the daily timer.

### How the app stays under the free 10 GB

| Safeguard | Number |
| --- | --- |
| The app's ceiling, counted before an upload starts | 8 GB (8,000,000,000 bytes) |
| Of that, full-size videos | 5 GB |
| Full-size videos removed | at 60 days, or oldest unstarred first when their share is full |
| Nightly check of the bucket itself | removes anything no record owns; counts backups |
| Uploads lock if the bucket is ever found to hold | 9 GB or more |
| Write operations a month | 500,000 (half of what is free) |

Settings, then "Team video storage" shows all of it: how much is used, what
the last nightly check found in the bucket, whether uploads are locked, and
the month's count.

### If the budget alert arrives, or uploads lock

1. Open Settings in the app and read "Team video storage".
2. Delete clips that are no longer needed, full-size videos first. Deleting is
   free and takes effect at once.
3. The lock lifts by itself at the next nightly check (08:17 UTC).
4. If the numbers in the app and in the Cloudflare dashboard disagree, the
   dashboard is right. Empty what is not needed from the bucket there, and
   report it: the app's counting has a fault.

### Once a month (two minutes)

Compare the R2 bucket's size in the Cloudflare dashboard with "Checked against
the storage itself" in the app. They should match.

Until the bucket exists the app works as before and answers "Video storage
isn't turned on yet" when someone adds a clip.

## Deploying the Worker

`.github/workflows/ci.yml` deploys the Worker from `main` when the repository
has two Actions secrets. Without them the job says so and skips.

| Secret | Where it comes from |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template, plus Account → D1 → Edit |
| `CLOUDFLARE_ACCOUNT_ID` | Workers & Pages overview, right-hand column |

By hand, from a machine that is signed in to Wrangler:

```bash
npx wrangler d1 migrations apply cpz-dev --remote --config api/wrangler.jsonc
npx wrangler deploy --config api/wrangler.jsonc
```

## Local development and tests

Nothing needs a Cloudflare account. `npm test` runs the Worker and a local
database inside Miniflare with a stand-in for Google
(`tests/api/harness.js`). `npm run test:e2e` builds the app against that local
backend and signs in at phone size (`tests/e2e/signin.spec.js`).

## Free-plan limits to keep in mind

| Limit | Free allowance | Our use |
| --- | --- | --- |
| Worker requests | 100,000 a day | one per save, six per screen refresh |
| D1 rows read | 5 million a day | a refresh reads one player's records |
| D1 rows written | 100,000 a day | one per save |
| D1 size | 500 MB per database | text records only; video is in R2 |
| R2 storage | 10 GB | the app stops at 8 GB: 5 GB of full-size videos, 3 GB of small copies and backups; uploads lock at 9 GB |
| R2 write operations | 1 million a month | the app stops at 500,000 |
| R2 read operations | 10 million a month | every read passes the Worker, which stops at 100,000 requests a day |
| Timers | 5 per account | one is used: housekeeping, daily |
| D1 restore | 7 days, point in time | off-site backup follows in Sprint 3 |

The sign-in routes are not rate-limited yet. That is a Sprint 9 item.
