# Spec: fund the challenge prize via the admin, never the acting user

Status: **done** — implemented as `ensurePrizeFunding` in `import_challenges.js`.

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

## Approach (as implemented)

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

## Resolved decisions

- **Admin funding endpoint/field.** `PUT /api/v3/hall/heroes/:heroId` with body
  `{ "balance": <n> }`, sent with `ADMIN_HEADERS()`. The route is admin-gated —
  verified on the instance: 200 with the admin credentials, 401 with `USER_ID`'s.
  The same route's `itemPath`/`itemVal` fields grant arbitrary items, which is
  the only way to award a non-gem prize (out of scope here; see CLAUDE.md).
- **Conversion.** Habitica's `balance` is **gems ÷ 4** (the instance admin holds
  `balance: 5000` = 20,000 gems; `USER_ID` held `0.25` = 1 gem). `ensurePrizeFunding`
  reads `GET /api/v3/user` as the user and compares **in `balance` units** —
  `balance >= prizeGems / 4` — then writes `balance: prizeGems / 4`, which is exact
  for integer prizes with no float drift.

  The comparison deliberately stays in `balance` units. An earlier version converted
  to gems first with `Math.round(balance * 4)`, which rounds a *deficient* balance up
  past the threshold: with `balance: 1.9` and an 8-gem prize it computed 8 gems, skipped
  the top-up, and let the create fail with `CantAffordPrize` — the exact failure this
  function exists to prevent.
- **Prize validation.** `normalizePrize` rejects anything that isn't a whole number of
  gems ≥ 0 before any funding happens, since the prize drives a real balance write and a
  fractional or negative value would produce a nonsense transfer.
- **Exact, no buffer, no reclaim.** The write only happens when the user is short,
  so setting the balance to `prizeGems / 4` is precisely a top-up by the shortfall
  and never lowers it. Leftover gems are not reclaimed.
- **"After the fact" semantics.** Unchanged from the problem statement: the prize
  is escrowed at creation and immutable (`PUT /api/v3/challenges/:id` accepts only
  `name`/`summary`/`description`), so this is realized as pre-funding, never as a
  post-create adjustment. A genuine change still means delete + recreate.
- **Scope.** Gated on `dest.fundFromAdmin`, true only for `--tavern`/`--group`.
  The no-flag public path and `--delete`/`--list-categories` are untouched, and
  the funding branch is skipped entirely when `prize` is `0`.
- **Rate limits.** Reuses the existing `sleep(200)` pacing after the funding write.
- **Failure handling.** The call sits inside `importChallenge`'s existing `try`,
  so a funding failure reports `✗` for that one challenge and the run continues.
