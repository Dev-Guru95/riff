# Capacity and hardening — December 2026

What changed in response to the Snyk scan and load test of 3 December 2026
(`main` @ 30deca4), and what still has to be done on the server by hand.

The two reports are the source of the numbers quoted here:
`riff-load-test-2026-12-03.md` and `riff-snyk-scan-2026-12-03.md`.

Headline from the load test: with the leaderboard left out, riff served **200
requests per second at 100,000 artists, 15 ms p95, no errors, under one CPU
core**. Courses, profile, notifications, community and missions are all fine.
Four things were not.

## 1. Next.js 16.2.9 → 16.4.6

Snyk's critical findings were all in Next.js: remote code execution
(SNYK-JS-NEXT-21243979), deserialization of untrusted data, a vulnerable
bundled component (all fixed in 16.4.1) and a directory traversal with a public
proof-of-concept exploit (CVE-2026-75604, fixed in 16.3.3). riff runs
`next start` next to the production SoundRig API, so a server-side exploit here
is not confined to riff.

16.4.6 is the newest 16.4 release — one minor ahead rather than two, which is
the smallest jump that clears every finding. `pnpm update` brought the rest of
the dependency tree up inside its existing semver ranges.

One knock-on: `eslint-config-next` 16.4 applies the TypeScript
`no-require-imports` rule to plain `.js` too, which flagged the Electron main
process in `desktop/src/main.js` — a file that has to use `require`. The rule is
switched off for `desktop/**/*.js` in `eslint.config.mjs`.

## 2. The leaderboard

The report's "hard limit" finding: **from 32,766 active artists, /dashboard and
/leaderboard returned 500 to everyone**, web and mobile, with no traffic at all.
Before that it was merely slow and enormous — 2.8 s and 1.1 GB of heap at
10,000 artists, 11 s and 1.8 GB at 32,765 — and it blocked the event loop for
the whole recompute, so unrelated requests went from 7 ms to about a second at
the 95th percentile.

All three symptoms had one cause. `computeLeaderboardUncached()` derived the
entire board on every read: one `prisma.user.findMany` over every active artist,
including each one's profile, level, streak, passed quiz attempts, reviewed
submissions and completed lessons, then scored and sorted them in JavaScript.
Prisma sent every artist id as its own bind variable, and Postgres refuses more
than 32,767 in one statement.

### What it does now

Scores live in the database and are maintained incrementally
(`src/lib/leaderboard.ts`, `prisma/migrations/20261210120000_leaderboard_scores`).

| | Table | Purpose |
| --- | --- | --- |
| Scores | `LeaderboardScore` | One pre-scored, denormalised row per rankable artist. Indexed on the full ranking order: `(composite DESC, totalXp DESC, userId)`. |
| Genre cohorts | `LeaderboardScoreGenre` | One row per (artist, genre), so a genre rank is an indexed count rather than a scan with a `LIKE` over the JSON `genres` column. |
| Cohort maxima | `LeaderboardStats` | The `maxXp` / `maxSpeed` / `maxStreak` divisors for the min–max normalisation. |

Writes:

- `refreshUserScore(userId)` — a handful of indexed statements for one artist,
  called from `awardXp` (which every scoring event funnels through), the two
  submission-review routes, `PATCH /api/profile` and signup.
- `refreshLeaderboard()` — the whole cohort in four set-based statements. No
  per-artist bind variables and nothing held in Node's heap, so it is flat in
  the number of artists instead of failing at 32,766 of them. Reads trigger it
  at most every five minutes; `GET /api/cron/leaderboard` runs it on demand.

Reads:

- A rank is `count(*) + 1` over the index — `getUserRanks` is three of those,
  where it used to drag in the entire cohort.
- The board page is `order by composite desc limit 50`.
- The weekly reward run reads only the top N, and snapshots the board in one
  `INSERT ... SELECT` instead of one `INSERT` per artist (100,000 round-trips on
  a 100,000-artist board).

Two smaller things from the report went with it:

- `Math.max(1, ...raw.map(…))` threw "Maximum call stack size exceeded" past
  roughly 100,000 elements. There is no spread left; the maxima are
  `MAX()` in SQL.
- The 15-second cache was a module variable, so the API routes and the pages
  each had their own copy (the test watched 1.3 GB become 1.8 GB), and nothing
  made concurrent requests share one recompute. The shared state that remains
  hangs off `globalThis`, and both the cohort refresh and the per-artist
  refresh share an in-flight promise.

### Tie-breaking

Unchanged in order — composite desc, then XP desc, then `userId` ascending — but
the last step now uses the database collation where the old code used
`localeCompare`. For cuids, which are lowercase alphanumerics, the two agree.

### Behaviour that did change

The migration backfills every active artist, so the board is correct the moment
it deploys. If it is ever run against a database where the backfill did not
happen, the first read builds the board and waits for it, once.

## 3. Login

`bcryptjs` is pure JavaScript, so each hash at cost 12 ran on Node's only
thread: about 2.7 logins per second, and `/api/health` went from 9 ms to a p95
of 13.4 s at 4 logins/s and a maximum of 27.9 s at 8.

`src/lib/auth.ts` now uses the native `bcrypt` package, which hashes on libuv's
thread pool. The event loop keeps serving other requests, and hashes run in
parallel up to the pool size — **4 by default**, so raise `UV_THREADPOOL_SIZE`
in the service environment if logins become the bottleneck again.

No password reset is needed: the two implementations read each other's hashes,
which is why the cost factor is unchanged at 12. `prisma/seed.ts`,
`prisma/create-admin.ts` and `scripts/build-static-feedback.ts` still use
`bcryptjs` on purpose — the last one needs the `$2a$` prefix that PHP's
`password_verify()` accepts.

`bcrypt` is a native addon, so it is in `serverExternalPackages` (next.config.ts)
and in `pnpm.onlyBuiltDependencies` (package.json). A deploy that installs with
`--ignore-scripts` will not build it and riff will not start.

## 4. The rate-limit bypass

`clientIp()` returned the **first** `X-Forwarded-For` entry, which is whatever
the client sent — nginx and Cloudflare only append. The test sent a random one
per request and put 450 logins through a 10-per-minute limit with **none**
blocked. The same key guards signup, forgot-password, reset and account
deletion.

It now reads only a value a proxy wrote, and normalises it so one address
cannot occupy several buckets.

**On this server the default is already correct and nothing needs configuring.**
nginx includes `cloudflare.inc` at `http` level, which sets
`real_ip_header CF-Connecting-IP` over Cloudflare's ranges, and the riff vhost
appends the resulting `$remote_addr` with `$proxy_add_x_forwarded_for` — so the
last `X-Forwarded-For` entry is the true client IP, which is what one trusted
hop reads. Verified on staging: a random spoofed first hop now gets 10 through
and 5 blocked, where the load test put 450 of 450 through. The full reasoning,
and why `CLIENT_IP_HEADER=cf-connecting-ip` would be a step backwards here, is
under "The client-IP setting" below.

`CLIENT_IP_HEADER` and `TRUSTED_PROXY_HOPS` exist for a different front end:

| | Setting |
| --- | --- |
| nginx appending the peer (this server) | nothing to set — `TRUSTED_PROXY_HOPS` defaults to 1 |
| two appending proxies in series | `TRUSTED_PROXY_HOPS=2` |
| a proxy that overwrites rather than appends | `CLIENT_IP_HEADER=` whatever it writes |

**Getting this wrong is silent** — it does not break anything visible, it turns
the limits off. `src/lib/ratelimit.test.ts` covers the spoofing cases.

Naming a header in `CLIENT_IP_HEADER` is only safe if riff cannot be reached
except through the proxy that sets it. If the origin is reachable directly, a
client can send the header itself, which is the same bug in a new costume —
which is precisely why it is not used here.

## 5. Indexes

`QuizAttempt` and `Submission` had no index on `userId`, so every per-artist
lookup scanned the whole table. Added: `@@index([userId])` on both, plus
`@@index([userId, status])` on `Submission` for the "this artist's reviewed
submissions" filter that scoring and the milestones both ask for.

The `CREATE INDEX` statements take a brief write lock. At riff's current size
that is milliseconds; on a much larger table, run them by hand as
`CREATE INDEX CONCURRENTLY` first (which cannot run inside the transaction
Prisma wraps a migration in) and then mark the migration applied.

## 6. Snyk code findings

- **Stripe redirects** (`PricingClient`, `BillingClient`) assigned a URL from a
  JSON response straight to `window.location.href`. Both now go through
  `redirectToStripe()` (`src/lib/stripe-redirect.ts`), which requires https and
  an exact Stripe host. `NEXT_PUBLIC_STRIPE_REDIRECT_HOSTS` adds a
  Stripe-served custom checkout domain if one is ever configured.
- **User-written links** — link-in-bio (a public page) and card attachments now
  check the scheme where they are rendered, through one shared `safeHref()`
  (`src/lib/safe-url.ts`), not only where they are saved. Card descriptions
  already did, via `renderMarkdown`.

  The public link page previously prefixed `https://` onto anything that did
  not start with it, which defused a `javascript:` link by mangling it into
  nonsense — protection by accident, and it still rendered a dead link.
  `cleanLinks()` in `studio-growth.ts` uses the same validator now, which also
  catches `java\nscript:` — browsers ignore control characters when they read a
  scheme, so that got past the old prefix match and still ran.

  The Expo app has the same allow-list, applied where it opens a link rather
  than where it draws one; see §7.

The other Snyk findings were checked and need no change: the hard-coded-secret
hits are a development-only fallback, a storage-key name and seed data, and the
remaining DOM-XSS hits render server-generated links.

## 7. Mobile

The Expo app is not a separate product with separate problems: it talks to the
same Next.js deployment over `/api/mobile/*` and `/api/auth/*`. So most of the
work above reaches it without a line of app code changing. The parts that do
not are the ones where the phone, not the server, decides what to open.

### Already covered, because the backend is shared

| Fix | Why the app gets it |
|---|---|
| Next.js 16.4.6 | One deployment serves both. |
| Leaderboard rewrite | `/api/mobile/leaderboard` uses `getLeaderboardPage` + `getMyRow`; `/api/mobile/dashboard` uses `getUserRanks`. `LeaderboardResponse` is unchanged — same `page`/`hasNext`/`total`/`rows`/`me`/`share`/`needsStageName` — so `mobile/src/app/(app)/leaderboard.tsx` needed no edit, and it was already reading `total` for the "all N of you" line. |
| Native `bcrypt` | `AuthProvider` posts to `/api/auth/login` and `/api/auth/signup`, the website's own routes. The app benefits most: a phone on mobile data holds its connection open longer, so a blocked event loop costs it more. |
| Rate-limit `clientIp` | Same routes, same limiter. Note the app and the browser now share a bucket per IP, which is correct — an artist on hotel wifi is one client. |
| `QuizAttempt` / `Submission` indexes | Same database. |

No Stripe counterpart exists to allow-list: the app deliberately takes no
payment at all (App Store 3.1.1 / Play Payments), `/api/billing/checkout`
refuses the native client, and `settings/billing.tsx` opens no portal URL.
`checkout.tsx` only sends a discount code. There is nothing to redirect.

### What did need app code: what the phone opens

The web fix was "reject `javascript:` URLs at render". On a phone that
understates it. A tapped `javascript:` URL does little in a Chrome Custom Tab,
but `Linking.openURL` hands the value to the **platform** — on Android an
`intent://` URL can start another app's component, and `file://` and
`content://` reach past the app. So the allow-list matters more here, not less.

`mobile/src/lib/safe-url.ts` mirrors the web's, with the same schemes and the
same control-character stripping, but **not** the same implementation. React
Native's `URL` (`react-native/Libraries/Blob/URL.js`) is a regex shim: it never
throws on malformed input, `href` hands back the string it was given, and
`hostname` only matches an http(s) authority. The web version's `new URL()` +
`url.href` round-trip would therefore prove nothing on a device and would pass
anything it could not parse, so the native one parses the scheme and authority
by hand. It exports three answers to three different questions:

- `safeHref` — may this be opened at all? (http, https, mailto, or a riff path)
- `safeLinkUrl` — may `Linking.openURL` have it? (absolute; mailto allowed)
- `safeBrowserUrl` — may the in-app browser load it? (absolute http(s) only)

Applied at the chokepoints rather than at twenty screens:

- **`mobile/src/lib/links.ts`** — `openLink()` and `openInBrowser()` both check.
  Between them they are every link the app opens from server data: notification
  links, lesson resource links, an artist's submission `externalLink`, URLs an
  admin taps out of lesson content, the Skool community URL. `openLink` also
  routes `mailto:` to the mail app, which it previously turned into
  `https://riffartists.com/mailto:…`.
- **`Markdown.tsx`** — had its own `/^(https?:\/\/|mailto:)/i` prefix test.
  That was already fail-closed, so nothing was getting through, but it is now
  the shared rule, which also strips the characters a parser ignores inside a
  scheme.
- **`ShareToSkool.tsx`** — `Linking.openURL(share.url)` was the one call that
  bypassed `links.ts` entirely. Now checked, so a misconfigured community URL
  cannot launch something else.
- **`boards/CardSections.tsx`** — card attachments, the native twin of the web's
  `CardModal`. A row whose URL is not openable is still listed with its name and
  size — it is someone's file — but it is not tappable.
- **`studio/link-in-bio.tsx`** — the preview now marks a link the public page
  will not publish. Worth doing because `cleanLinks()` went from a `javascript:`
  deny-list to an allow-list, so a scheme that used to be saved (`ftp:`,
  `myapp:`) is now dropped, and silently dropping it is how a bug report starts.
- **`admin/security.tsx`** is deliberately *not* checked: `otpauth:` is the
  point there, and the value is built by riff's own `/api/admin/2fa`.

### One extra, found while auditing those call sites

`mailto:` links built from a support ticket's own `email` field interpolated it
raw — on the web in `admin/support/page.tsx` and `admin/feedback/page.tsx`, and
in the app in `admin/support.tsx`. The scheme is fixed, so nothing can be
smuggled, but an address reading `a@b.com?bcc=…&body=…` adds headers to the
compose window of whoever clicks it, and the only people who see these are
admins. All three now use `mailtoHref()`, which strips everything that steers a
URL and checks the shape of what is left. Not in the reports; found next door to
something that was.

### The dependency advisory

`expo-router` was 57.0.25 with a high-severity advisory
(GHSA-qr28-fpjm-wq7f, a denial of service in `decode-uri-component`, reached
through `query-string`).

The report asked for `expo-router` 58.0.13. **That is not available to riff
yet**: 58.x belongs to Expo SDK 58 — its peers require `@expo/ui` ^58,
`expo-linking` ^58, `expo-constants` ^58 and so on — and the app is on SDK
~57.0.27. Taking it would mean migrating the whole app to SDK 58, which is its
own piece of work and cannot be verified without a device or working emulator.

So instead:

- `expo-router` → `~57.0.32`, the newest release in the SDK 57 line.
- An `overrides` entry pins `decode-uri-component` to `^0.5.1`, the version that
  fixes **both** of its advisories. That closes the finding at its root rather
  than by taking a major upgrade for it.
- `npm audit fix` cleared the rest of the high and critical findings
  (`cross-spawn`, `node-forge`, `ws`, `zod`, `@expo/cli`) with lockfile-only
  changes.

`npm audit` in `mobile/` goes from 1 critical + 4 high + 17 moderate to **7
moderate**, all in Expo's build tooling (`expo`, `@expo/fingerprint`,
`minimatch`) and all needing an SDK upgrade. None of it is code that runs on the
phone. Revisit with `npx expo install --fix` when Expo publishes patched SDK 57
versions, and plan the SDK 58 move separately.

## Verified on staging, 11 December 2026

All of this ran on `riff-staging` (port 4004, schema `riff_staging`) on the same
VPS and the same Postgres as production. Production was not touched.

### What the migration did

`20261210120000_leaderboard_scores` applied as the only pending migration:
three tables, three indexes, and a backfill of every active artist. Staging has
one artist, so the backfill proved the statements run, not that they scale.

### Scale — the claim this whole change exists to make

Measured by building a synthetic cohort in a throwaway schema and calling the
real functions. The old implementation returned **500 for everyone** from
32,766 artists, because it passed one bind parameter per artist and Postgres
caps those at 32,767.

| | 40,000 artists | 100,000 artists |
|---|---|---|
| `refreshLeaderboard()` (whole cohort, background) | 3,279 ms | 7,513 ms |
| `getLeaderboardPage()` page 1 | 14 ms | 38 ms |
| `getLeaderboardPage()` page 500 | 9 ms | 18 ms |
| `getUserRanks()` (global + country + genre) | 19 ms | 51 ms |
| `getMyRow()` | 8 ms | 12 ms |
| `getLeaderboardTop(1000)` | 9 ms | 10 ms |
| peak Node heap | **13 MB** | **12 MB** |

For comparison, the load test measured the old code at 2.8 s / 1.1 GB with
10,000 artists and 11 s / 1.8 GB with 32,765 — then a hard failure one artist
later. The ceiling is gone and the memory growth with it.

### Two bugs the database found that nothing else could

Both were in code that type-checked, linted and passed every unit test.

1. **`rankWithin` read the composite into JS and sent it back as a parameter.**
   A double does not survive that round trip exactly, so the value Postgres
   compared against could land just below the one it had stored — the artist's
   own row then satisfied `composite > $1` and counted itself. The integration
   suite caught it as `getUserRanks` reporting 3 where the page's own ordering
   said 2. The comparison is now row-to-row inside one statement, so a page
   position and a rank count cannot disagree.

2. **The `globalThis` cache was captured in a module constant**, so clearing the
   global left this module still writing to the old object. It now resolves on
   every access. The visible symptom was a board that stayed empty on first read
   in a database the backfill had never run against.

### Everything that ran

| Check | Result |
|---|---|
| `prisma migrate deploy` | 1 migration applied; 3 tables, 3 indexes, backfill ran |
| `leaderboard.integration.test.ts` | **17/17 pass** against real Postgres |
| Whole suite with `TEST_DATABASE_URL` | **287/287 pass, nothing skipped** — the first time this project's full suite has run |
| Native `bcrypt` in the pm2 process | loads; verifies a hash written by `bcryptjs` (`$2b$10$`); login 200, wrong password 401 |
| `/api/health` during 8 concurrent logins | **200 in 6 ms** (the load test measured p95 13.4 s at 4 logins/s) |
| Rate limit, one IP, limit 10/min | 10 through, 5 × 429 |
| Rate limit, random `X-Forwarded-For` per request | 10 through, 5 × 429 — the report measured **450 of 450 through** |
| A genuinely different client | 401, not 429 — no collateral blocking |
| `POST /api/cron/leaderboard` | 200, `{"ranked":1,"ms":10}`; 401 without a secret or admin session |
| `/leaderboard`, `/dashboard` signed in | 200, renders the ranked row |
| `/api/mobile/leaderboard`, `/api/mobile/dashboard` | 200, correct shape, all three ranks populated |
| 12 concurrent page loads against `connection_limit=10` | all 200 — they queue on `pool_timeout`, they do not error |

## The client-IP setting: not needed here, and would make things worse

§4 recommended configuring `CLIENT_IP_HEADER`. **Reading the server's actual
nginx configuration shows that is wrong for this box**, so the recommendation is
withdrawn.

What is actually in front of riff:

- `/etc/nginx/conf.d/cloudflare.inc` is included at `http` level and sets
  `real_ip_header CF-Connecting-IP` with `set_real_ip_from` for every Cloudflare
  range. nginx therefore rewrites `$remote_addr` to the true client IP, and only
  trusts `CF-Connecting-IP` when the peer really is Cloudflare.
- The riff vhost then sets
  `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for`, which *appends*
  that already-corrected `$remote_addr` to whatever the client sent.

So the **last** entry of `X-Forwarded-For` is the true client IP, which is
exactly what `clientIp()` reads with the default of one trusted hop. No
configuration needed.

Setting `CLIENT_IP_HEADER=cf-connecting-ip` would be actively worse. Someone who
hits the origin IP directly, bypassing Cloudflare, controls that header
completely — nginx's realip only rewrites it for Cloudflare peers. The appended
last hop stays correct even then, because nginx appends the real peer address.
The first staging run appeared to show the bypass still open; that test was
invalid — `curl` to `localhost:4004` has no proxy in front, so the single
spoofed entry genuinely *was* the last hop.

## Still to do on the server

These are not in the repository. `ecosystem.config.js` and `.env` live on the
VPS and the deploy script deliberately leaves both alone.

1. ~~**Set the connection pool**~~ — **done on live, 12 December 2026**, and on
   staging. `DATABASE_URL` now carries:

   ```
   &connection_limit=10&pool_timeout=20
   ```

   **Two ways this goes wrong, both of which happened here.** Append it inside
   the quotes of `DATABASE_URL`, joined with `&` because the URL already carries
   `?schema=`.

   - Appending **after** a closing quote leaves the parameters outside the
     value, where they are silently ignored and the app answers `/api/health`
     with 503. That is how it was first applied to staging.
   - Live's line was **not quoted at all**, so appending at end of line produced
     a bare value containing `&`. The app was fine — Next reads `.env` with
     dotenv, not a shell — but `set -a && . ./.env`, which is the documented way
     to run a read-only live query, stops setting `DATABASE_URL`, because bash
     reads `&` as a job separator and runs the assignment in a subshell. Live's
     line is now quoted, which fixes both; dotenv strips the surrounding quotes,
     and staging has run quoted all along.

   Always finish by checking both consumers: `/api/health` (the app) **and**
   `( set -a; . ./.env; set +a; echo "${DATABASE_URL:+ok}" )` (the tooling).

   Prisma's default is `cpus * 2 + 1`, which is 5 on the 2-vCPU box — the test
   saw 11% of requests fail with pool timeouts at 10 req/s.

   Budget, measured 12 December 2026: `max_connections` is **100** and **53 were
   already in use** by everything sharing the box, the production SoundRig API
   included. Raising riff from its default 5 to 10, with staging also at 10,
   takes the total to roughly 63. That fits, but it is not a setting to raise
   further without re-checking `pg_stat_activity` first.

2. ~~**Cap riff's memory in pm2**~~ — **already done.** Checked on the box on
   12 December 2026: live's `ecosystem.config.js` already carries
   `max_memory_restart: "600M"` (pm2 reports 629145600 bytes), and staging
   carries `400M`. `docs/STAGING.md` says production does not cap its memory;
   that sentence is out of date.

3. ~~**Run the migration on production**~~ — **done, 12 December 2026.** Two
   migrations were pending on live, not one: `20261104120000_project_feedback`
   had never been applied there either. Both applied cleanly, after a dry run of
   the same migrations against a restored copy of the live schema. Live is small
   (11 active artists, 5 quiz attempts, 11 submissions, 33 lesson-progress
   rows), so the `CREATE INDEX` lock was negligible and the
   `CREATE INDEX CONCURRENTLY` escape hatch in the migration header was not
   needed. The board came out with 11 ranked artists and 0 genre rows — correct,
   because no live artist has set any genres yet, so genre rank reads "—" until
   they do.

4. **Schedule the refresh.** `POST /api/cron/leaderboard` every 5–15 minutes
   keeps the cohort maxima fresh without any request ever waiting on a
   recompute. Per-artist scores already update inline on scoring events, so
   this is a safety net rather than the main path.

5. `CRON_SECRET` is **not set in staging's `.env`**, so the cron route there can
   only be driven by an admin session. Set it in both if the schedule above is
   driven by `curl`.

6. Optionally **raise `UV_THREADPOOL_SIZE`** above 4 if login throughput needs
   to go past roughly 10/s. Staging's seeded hashes are cost 10 (~70 ms), not
   the cost 12 new passwords get, so measure against a real account before
   deciding.

Staging first, as always — see `docs/STAGING.md`.

## Running the database-backed tests

23 of the suite's tests skip without a Postgres, which is why two real bugs in
this work reached staging before anything caught them. They are not
hard to run — point `TEST_DATABASE_URL` at any Postgres and each suite creates
its own throwaway schema, pushes the Prisma schema into it and drops it
afterwards. It never touches the schema in the URL.

On the VPS, where the database is local:

```bash
ssh riff-prod
cd ~/apps/riff-staging
TEST_DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | sed 's/^DATABASE_URL=//' | tr -d '"')" \
  npx vitest run
```

That is the whole suite — 287 tests, nothing skipped. Worth doing before any
production deploy that touches `src/lib/leaderboard.ts`, `rewards.ts`,
`achievements.ts` or `enrollment.ts`, because those are the files whose SQL a
type-check cannot judge.

## Re-testing

The load-test harness and its 100,000-artist database are kept until
**16 December 2026**. To re-run: pull the new commit into
`/home/soundrigload/riff`, rebuild, run the same `run2.sh` lines, and this time
**raise the artist count past 32,766** — that ceiling is what the leaderboard
work was for, and clearing it is the thing to prove.

Worth measuring specifically:

- the dashboard and the board above 32,766 artists (was: 500 for everyone);
- login throughput and `/api/health` latency during logins (was: 2.7/s, 27.9 s);
- the login limit with a random `X-Forwarded-For` (was: 450 of 450 through).

### On a phone

The app's checks cannot be exercised by the load harness. On a build from this
commit, worth tapping through once:

- the leaderboard, including page 2 and the "Share #N" button (the response
  shape did not change, but the SQL behind it is entirely new);
- a card attachment on a board, and a link inside a card description;
- "Copy caption & open Skool" from any achievement;
- an admin tapping a support ticket's email address.

Each of those now passes through `mobile/src/lib/safe-url.ts`. A refusal logs
`openLink: refused a link…` or `openInBrowser: refused a link…` to the Metro
console, so a link that stops working is visible rather than silent.
