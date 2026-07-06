# Spec: fund the challenge prize via the admin, never the acting user

Status: **future / not started**

## Problem

When creating a challenge as the acting user (`--group` or `--tavern`), the
`prize` gems are escrowed from **that user's** (`USER_ID`) gem balance at creation
time. If the user can't cover it, the entire create call fails hard:

```
✗ 401 NotAuthorized: "You can't afford this prize. Purchase more gems or lower the prize amount."
```

Observed while creating the "Bedroom Bedding Upgrade" challenge with `--group`
and an 8-gem prize: `USER_ID` had an insufficient balance, so the create failed
and the only way to land the challenge was to drop the prize to `0`. Requiring
the human to top up their own gems (or silently zeroing the reward) is exactly
what we want to avoid.

Relevant code:

- `importChallenge` (`import_challenges.js`) sends `prize: challenge.prize || 0`
  in a single atomic `POST /api/v3/challenges` using `dest.headers`.
- For `--group`/`--tavern`, `dest.headers` is `USER_HEADERS()` — so the prize is
  charged to `USER_ID`, not the admin (`main`, the `dest` ternary).
- We already hold admin credentials on the self-hosted instance
  (`ADMIN_HEADERS()`), which the default (no-flag) public path uses to create as
  the admin — that path affords the prize from the admin's balance and doesn't
  hit this problem.

## Requirement

A challenge's intended `prize` should always be applied without depending on the
acting user's current gem balance. Use the **admin** to cover the gem cost so the
import never fails on affordability and never has to fall back to a `0` prize.

## Proposed approach (to refine when picked up)

The Habitica `prize` is deducted from the **creator's** balance at creation and
is **immutable afterward** (there is no edit-prize endpoint) — so the funding
must happen *before* the create call, not by editing the prize later. For the
user-credential destinations (`--group`/`--tavern`):

1. Before creating, compute the shortfall between the intended `prize` and
   `USER_ID`'s current gem balance (`GET /api/v3/user`, `data.balance`).
2. If short, use `ADMIN_HEADERS()` to credit `USER_ID`'s balance by the shortfall
   (self-hosted admin capability — see open questions for the exact endpoint).
3. Create the challenge as the user; the escrow now succeeds with the full prize.

Wire it as an automatic prerequisite inside the group/tavern import flow (so no
new flag is needed at call time), gated behind admin creds already validated by
`validateEnv`. Keep the no-flag public path unchanged — it already funds from the
admin.

## Notes / open questions

- **Exact admin funding endpoint/field.** Confirm how a self-hosted admin grants
  gems to another user (likely a balance update on the target user; note
  Habitica's `balance` is in the internal gem currency, not a 1:1 gem count —
  verify the conversion before writing amounts). This is the main thing to nail
  down before implementation.
- **"After the fact" semantics.** Because the prize is escrowed at creation and
  immutable, "admin sets the gem amount" is realized as admin *pre-funding the
  user* rather than adjusting the challenge post-create. If a genuine post-create
  adjustment is ever wanted, it would mean delete + recreate.
- **Exact vs. buffer / no refund.** Decide whether to credit only the shortfall
  or a small buffer, and whether leftover admin-granted gems should be reclaimed
  (probably not — simpler to leave them).
- **Scope.** Only `--group`/`--tavern` (user-credential) creates need this; the
  admin already affords the public path. `--delete`/`--list-categories` are
  unaffected.
- **Idempotency / rate limits.** Funding adds an extra admin call per run; reuse
  the existing `sleep()` pacing so it doesn't trip rate limiting.
- No test/mock mode exists; verification means a live round trip — set a prize
  above `USER_ID`'s balance and confirm the create succeeds with the full prize.
