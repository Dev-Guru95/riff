# Whop integration

A second way into the gated parts of Riff, for members who arrive through a Whop
hub instead of Skool.

## Who gets the AI Coach

Three independent routes, any one of which is enough (`src/lib/coach-access.ts`):

| Route | Granted by | Where a refusal sends them |
| --- | --- | --- |
| **Riff Pro** | an active paid plan on Riff itself | `/pricing` |
| **Skool** | an admin verifying the member by hand | `/community` |
| **Whop** | an active entitlement, checked with Whop | the Whop upgrade URL |

Riff Pro is the ordinary one: `https://riffartists.com/coach` is a single link
that separates free from paying. Free artists get an upgrade screen, paying ones
get the coach, and a cancelled plan reverts on the spot — `getPlan` already
resolves expiry, promo plans and the billing-retry grace period.

A Whop member is never sent to Riff's own checkout, because their membership
already covers it and that would charge them twice.

**Status: live on production since 14 December 2026.** With the env vars unset,
every part of this is inert and Riff gates on Skool exactly as before, so other
environments are unaffected.

## The bug this shipped with once, and the guard against it

The first production deploy refused **every** state-changing request from
riffartists.com itself with a 403 — logins included. `src/proxy.ts` compared the
browser's `Origin` against `request.nextUrl.origin`, which behind the reverse
proxy is the internal address (`localhost:4003`), never the public one. Nothing
matched, so the CSRF guard rejected the site's own traffic.

It was rolled back within minutes and fixed by deriving the public identity from
`APP_URL` and the `X-Forwarded-*` headers instead (`requestSelfOrigins`). The
case is now covered by a test named "THE REGRESSION" in `src/lib/embedding.test.ts`.
If you touch the origin logic, run that file.

## How a Whop member reaches the Coach

1. Whop renders the app in an iframe at `{Base URL}/experiences/{experienceId}`.
2. Whop attaches a short-lived ES256 JWT, `x-whop-user-token`, to that request.
3. `src/lib/whop.ts` verifies it against Whop's public JWKS, pinning the issuer
   (`urn:whopcom:exp-proxy`) and the audience (our app id). Pinning the audience
   is what stops a token minted for somebody else's Whop app being replayed here.
4. `src/lib/coach-access.ts` asks Whop what that member is entitled to, caches the
   answer on the User row, and allows or refuses.
5. Entitled members are handed to `/coach`. Everyone else gets an upgrade screen.

## Why the Website Embed app cannot do this

Whop's **Website Embed** app puts an arbitrary URL in an iframe. It cannot carry
`x-whop-user-token`, because a custom header cannot be set on an `<iframe src>`.
That app can therefore *display* Riff but can never say who is looking at it, so
it cannot gate anything. Entitlement needs Riff registered as a real Whop app,
with its own Base URL, which is what `app_y2fi07973amKZL` is.

## Cancellations, refunds and lapses

Nothing here is granted permanently. Whop's answer is cached with a timestamp and
re-asked every `WHOP_CACHE_TTL_MS` (default 15 minutes), so a membership that is
cancelled, refunded, charged back or simply allowed to lapse stops working on the
next check. Lower the TTL to revoke faster, at the cost of more API calls.

Every failure path returns "no access": a missing key, an unreachable Whop, a
malformed reply, a timeout. The integration denies rather than grants.

## Embedding

Framing is off unless `RIFF_FRAME_ANCESTORS` names the origins allowed to do it.
Setting it does three things at once, and they only work together:

| File | What changes |
| --- | --- |
| `next.config.ts` | CSP `frame-ancestors`; `X-Frame-Options` is dropped (it has no allow-list) |
| `src/lib/auth.ts` | session cookie becomes `SameSite=None` — a Lax cookie is never sent inside a cross-site frame |
| `src/proxy.ts` | an Origin allow-list on state-changing API requests, replacing the CSRF cover that Lax was providing |

`RIFF_FRAME_ANCESTORS` is read at **build** time, so it must be set before
`next build`, not just before the process starts.

## Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `WHOP_APP_ID` | yes | `app_y2fi07973amKZL`. Not a secret. |
| `WHOP_API_KEY` | yes | **Server-only secret.** Never expose to the browser. |
| `WHOP_PRO_RESOURCE_ID` | no | Fallback resource for call sites without one. The experience route uses its own id. |
| `WHOP_UPGRADE_URL` | no | Where a member without Pro is sent to upgrade. |
| `WHOP_CACHE_TTL_MS` | no | Default 15 min. |
| `RIFF_FRAME_ANCESTORS` | yes, to embed | e.g. `"https://whop.com https://*.whop.com"` |

## What is still missing

- **No Riff product on Whop.** The Free/Pro split needs a product to check
  entitlement against. Creating it means setting a price.
- **No Riff product on Whop.** The Free/Pro split needs a product to check
  entitlement against. Creating it means setting a price.
- **The embed has still never been rendered by Whop**, because that needs the
  app installed against a product that does not exist yet.
