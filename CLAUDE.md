# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A single-file Node.js CLI (`import_challenges.js`) that imports/deletes Habitica challenges on a **self-hosted Habitica instance**, optionally sourcing challenge data live from habitica.com. Personal-use tool, not a library — no `src/`, `test/`, or build step.

## Commands

- Install: `npm install`
- Run: `node import_challenges.js [options]` (prefer this over `npm run import`, which makes passing flags awkward)
- `--file <path>` — import a challenge JSON file (single object or array)
- `--url <url>` — import one challenge fetched live from a habitica.com challenge URL
- `--group` — create in `GROUP_ID` as `USER_ID` (private guild/party); combines with `--file`/`--url`
- `--tavern` — create in `TAVERN_GROUP_ID` as `USER_ID`; combines with `--file`/`--url`
- `--delete <id>` — delete one challenge by ID (fetches it first to show its name)
- `--list-categories` — print the instance's valid category keys, then exit
- `--list-challenges` — list the destination group's challenges (id, name, prize, members, leader); combines with `--group`/`--tavern`
- Lint: `npm run lint` (ESLint flat config, `eslint.config.js`)
- No test framework is configured.

## Required env vars (`.env`, gitignored — see `.env.example`)

- `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY` — always required. `HABITICA_HOST` may be a bare hostname or full origin (`normalizeHost` prepends `https://`, strips trailing slash).
- `TAVERN_GROUP_ID` — target for the no-flag public import and `--tavern`; not needed for `--delete`/`--list-categories`.
- `USER_ID`, `API_KEY` — your own credentials; required for `--tavern`/`--group` (the acting user for the challenge and its tasks).
- `GROUP_ID` — the private guild for `--group` (currently the `Flächenplanung` guild). Any guild/party id works, but `--group` is the only non-Tavern destination flag.
- `HABITICA_COM_USER_ID`, `HABITICA_COM_API_KEY` — `--url` mode only (public habitica.com API).

## Gotchas

- **No flags** reads hardcoded filenames `take_this_challenges.json`/`additional_challenges.json`, which don't exist here → `ENOENT`. Always use `--file <path>` (or the `create-challenge` skill).
- Categories are a fixed set baked into the instance; there's no API to add more. Unknown keys are **silently dropped** (`console.warn` only) — run `--list-categories` before picking.
- `habitica_official` is a **staff-reserved category**: applying it as a non-admin (`--tavern`/`--group`) fails the whole create with `401 NotAuthorized` — not a silent drop. Distinct from the `official` **boolean**, which is admin-only and sent only on the no-flag path; on user paths `importChallenge` warns and drops it.
- `--url` fetches from public habitica.com; writes always go to `HABITICA_HOST`. Two different deployments.
- Destinations are three fixed cases resolved once in `main` (`dest = { group, headers, isAdmin, fundFromAdmin }`): no flag → admin → `TAVERN_GROUP_ID` (public); `--tavern` → user → `TAVERN_GROUP_ID`; `--group` → user → `GROUP_ID`. The same `dest.headers` create the challenge *and* its tasks (only the creator can add tasks). `validateEnv({ destination })` hard-errors if that case's env vars are missing.
- Public challenges (no-flag and `--tavern`) require `prize >= 1` — the Tavern rejects `0` with `NotAuthorized`. `--group` allows `prize: 0`.
- The `prize` is escrowed from the **creator's** gems at create time and is **immutable** — changing it means delete + recreate. Deleting **refunds** the prize to the creator (verified live), so admin-funded gems come back.
- Everything except the prize is editable in place as the challenge leader: `name`/`summary`/`description` via `PUT /api/v3/challenges/:id`; task `text`/`notes` **and full `checklist` replacement** via `PUT /api/v3/tasks/:taskId` (undocumented, verified live); new tasks via `POST /api/v3/tasks/challenge/:id`. The importer only creates — in-place edits are ad-hoc scripts with `USER_ID` creds.
- On `fundFromAdmin` destinations, `ensurePrizeFunding` tops `USER_ID` up from the admin before creating: `PUT /api/v3/hall/heroes/:heroId` (admin-only), where `balance` = **gems ÷ 4**. That write **assigns absolutely — there is no increment endpoint** — so it re-reads immediately before and after the write to avoid clobbering gems arriving mid-run; a one-round-trip race window remains. Full rationale: `spec/fund-challenge-prize-via-admin.md`.
- Unknown routes on this instance return an **HTML page with status 200**, not a JSON 404 — hence all three HTTP helpers go through `readApiResponse` (text → parse → status) instead of calling `res.json()` blind.
- **Items cannot be a challenge prize** — the live challenge model has no item field and `selectWinner` takes no body. Only out-of-band as admin: `PUT /api/v3/hall/heroes/:heroId` with `itemPath`/`itemVal` (valid paths from `GET /api/v3/models/user/paths`). Not implemented here.
- Admin gating on this instance is the granular `permissions.*` object (`fullAccess`, `challengeAdmin`, `moderator`, …) — **not** "contributor tier 8+" as apidoc.habitica.com claims. The admin here has `permissions.fullAccess: true` and an empty `contributor`.
- apidoc nests the create body under a `challenge` object; the real API takes it **flat** (what `importChallenge` sends). `categories` and inline task `checklist` are likewise absent from apidoc but accepted on create (verified live; `buildChecklist` normalizes strings and `{text, completed}` objects). Habits have no checklist in Habitica's model — it vanishes silently, so the importer warns and drops it there.
- A non-member can create in the Tavern/public guild, but a **private** guild/party requires the creator to be a member — hence `--group` uses `USER_ID`/`API_KEY`, not the admin's. Same reason `--delete` (admin creds) can't remove `--group` challenges, and `--list-challenges --group` must read as `USER_ID` (the admin gets `404 Group not found`).
- Habitica collapses single newlines in `notes`/`description` markdown. The authoring rules this implies (no lists in notes, one task = one outing, etc.) live in `.claude/skills/create-challenge/reference.md` under "Authoring guidance".
- No test/mock mode — every run hits the live instance, with manual `sleep()` rate-limiting. Confirm with the user before `--delete` or any write.
- No JSON schema file; the schema is documented in `reference.md` (above) and implemented in `import_challenges.js` (`buildTaskPayload`, `mapCategories`, etc.).
- A global skill at `~/.claude/skills/habitica-challenge/SKILL.md` drives this CLI from any directory. It's a thin entry point — schema lives in `reference.md`, gotchas here — keep those current rather than duplicating detail into the skill.

## Code style (`import_challenges.js`)

- ESM only (`"type": "module"` in package.json) — use `import`/`export`, not `require`.
- 2-space indentation, double quotes, semicolons.
- `camelCase` for functions/variables; `UPPER_SNAKE_CASE` for module-level constants derived from env.
- Preserve the aligned `=`/`:` formatting in config blocks and object literals (e.g. `const HOST      = process.env.HABITICA_HOST;`).
- `// --- Section Name ---` banner comments divide the file — keep new code within the appropriate section.
- Console output uses `✓`/`✗`/`⚠` prefixes for success/failure/warning — match this for new CLI output.
- Bulk operations catch per-item errors and continue (track pass/fail counts) rather than aborting on one failure.
