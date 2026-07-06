# Spec: delete challenges as the acting user (`--group` / `--tavern`)

Status: **future / not started**

## Problem

`--delete <id>` always authenticates as the **admin** (`deleteChallenge` in
`import_challenges.js` uses `ADMIN_HEADERS()`). Challenges created with `--group`
live in a **private** guild/party the admin isn't a member of, so the admin
can't see or delete them — the API returns `404 NotFound` ("Challenge not found
or you don't have access"). The same applies to challenges created via
`--tavern` where you may want to delete as yourself rather than the admin.

Observed while verifying the destination-flags feature: a `--group`-created
challenge could only be removed with `USER_ID`/`API_KEY`, not `--delete`.

## Requirement

Let `--delete` operate as the acting user when appropriate, so you can delete a
challenge you created in a private group.

## Proposed approach (to refine when picked up)

- Accept the destination flags alongside `--delete`, mirroring create:
  - `--delete <id>` (no flag) → admin creds (current behavior).
  - `--delete <id> --group` / `--delete <id> --tavern` → user creds
    (`USER_ID`/`API_KEY`).
- `deleteChallenge` should take a `headers` argument (like `apiPost` /
  `importChallenge` already do) instead of hardcoding `ADMIN_HEADERS()`; use it
  for both the pre-fetch (to show the name) and the DELETE.
- `validateEnv` for the delete path should require `USER_ID`/`API_KEY` when a
  destination flag is passed (reuse the existing `destination` handling).
- Update the `--delete` conflicts so it can combine with `--group`/`--tavern`
  (they currently conflict).
- Docs: note in `README.md` / `CLAUDE.md` that deleting a private-group
  challenge needs the matching user creds.

## Notes / open questions

- Consider whether a bare `--delete` should *fall back* to user creds on a 404,
  or keep the destination explicit (explicit is safer — deletes are
  irreversible).
- No test/mock mode exists; verification means a live create-then-delete round
  trip against the instance.
