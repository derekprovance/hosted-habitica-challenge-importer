# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A single-file Node.js CLI (`import_challenges.js`) that imports/deletes Habitica challenges against a **self-hosted Habitica instance**, optionally sourcing challenge data live from habitica.com. This is a personal-use tool, not a library — there is no `src/`, `test/`, or build step.

## Commands

- Install: `npm install`
- Run: `node import_challenges.js [options]` (the `npm run import` script is equivalent but doesn't make passing flags convenient — prefer calling `node import_challenges.js` directly)
- `--file <path>` — import a challenge JSON file (single object or array)
- `--url <url>` — import a single challenge fetched live from a habitica.com challenge URL
- `--group` — create challenges in `GROUP_ID` as `USER_ID` (private guild/party); usable with `--file`/`--url`
- `--tavern` — create challenges in `TAVERN_GROUP_ID` as `USER_ID`; usable with `--file`/`--url`
- `--delete <id>` — delete one challenge by ID from the self-hosted instance (fetches it first to show its name)
- `--list-categories` — print the instance's valid category keys, then exit
- `--list-challenges` — list the destination group's challenges (id, name, prize, members, leader), then exit; combines with `--group`/`--tavern` to pick the group
- Lint: `npm run lint` (ESLint flat config, `eslint.config.js`)
- No test framework is configured in this repo.

## Required env vars (`.env`, gitignored — see `.env.example`)

- `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY` — always required (self-hosted instance). `HABITICA_HOST` may be a bare hostname or a full origin; `normalizeHost` prepends `https://` and strips a trailing slash.
- `TAVERN_GROUP_ID` — target for the default (no-flag) public import and for `--tavern`; not required for `--delete` or `--list-categories`.
- `USER_ID`, `API_KEY` — your own Habitica credentials; required for `--tavern` and `--group` (the acting user for both the challenge and its tasks).
- `GROUP_ID` — the private guild challenges are created in (currently the `Flächenplanung` guild); required for `--group`. It can hold any guild or party id, but `--group` is the only destination flag, so whatever is set here is the only non-Tavern target available.
- `HABITICA_COM_USER_ID`, `HABITICA_COM_API_KEY` — only required for `--url` mode (public habitica.com API).

## Gotchas

- Running `node import_challenges.js` with **no flags** reads hardcoded filenames `take_this_challenges.json` and `additional_challenges.json`, which don't exist in this repo — it will throw `ENOENT`. Always use `--file <path>` (or the `create-challenge` skill) instead of the bare default.
- Habitica's challenge categories are a fixed set baked into the instance; there's no API to create new ones. Unknown category keys in JSON are **silently dropped** with only a `console.warn` — always run `--list-categories` first before picking categories for a new challenge.
- The `habitica_official` category is **staff-reserved**: assigning it as a non-admin user (i.e. via `--tavern`/`--group`, which act as `USER_ID`) makes the whole create call fail hard with `401 NotAuthorized: "You don't have the required privileges."` — it is *not* silently dropped like an unknown key. Don't use `habitica_official` unless creating as the admin. It appears in `--list-categories` output but a regular user can't apply it.
- The `habitica_official` **category** (above) and the `official` **boolean** are two different fields. `official: true` is admin-only and is only sent on the no-flag admin path; on `--tavern`/`--group` `importChallenge` warns and drops it rather than letting the create 401.
- `--url` mode always fetches from the real public habitica.com API; writes always go to the configurable self-hosted `HABITICA_HOST`. These are two different Habitica deployments.
- Destinations are three fixed cases selected by flag, resolved once per run in `main` (`dest = { group, headers, isAdmin, fundFromAdmin }`): no flag → admin creds → `TAVERN_GROUP_ID` (public); `--tavern` → user creds → `TAVERN_GROUP_ID`; `--group` → user creds → `GROUP_ID`. The same `dest.headers` create the challenge *and* its tasks (only the creator can add tasks). `validateEnv({ destination })` hard-errors if that case's env vars are missing.
- Public challenges (no-flag default and `--tavern`) require `prize >= 1`; Habitica rejects a `0` prize in the Tavern with `NotAuthorized`. A private `--group` challenge can have `prize: 0`.
- The `prize` is escrowed from the **creator's** gem balance at create time and is **immutable** afterwards — `PUT /api/v3/challenges/:id` accepts only `name`/`summary`/`description`. Changing a prize means delete + recreate. Everything *else* is editable in place as the challenge leader, though (no delete + recreate needed): task `text`/`notes` via `PUT /api/v3/tasks/:taskId`, **including full `checklist` replacement** (undocumented, like checklist-on-create, but verified live), and new tasks via `POST /api/v3/tasks/challenge/:id` after the fact. The importer only creates; in-place edits are ad-hoc scripts with the leader's (`USER_ID`) creds. Deleting a challenge **refunds** the escrowed prize to the creator (verified: balance went 0 → 8 gems on deleting an 8-gem challenge), so admin-funded gems come back rather than being lost.
- On the user-credential destinations (`fundFromAdmin`), `ensurePrizeFunding` tops `USER_ID` up from the admin before creating, so a prize larger than your gem balance no longer fails the create. Habitica's `balance` field is **gems ÷ 4**, and the top-up goes through `PUT /api/v3/hall/heroes/:heroId` (admin-only). The no-flag public path needs none of this — the admin already pays.
- That `balance` write **assigns absolutely — there is no increment endpoint** — so a top-up is a read-modify-write that would destroy gems arriving mid-run. `ensurePrizeFunding` re-reads immediately before the write and skips if the balance is already covered, then re-reads after to confirm the grant landed. A single round-trip window remains and can't be closed without an atomic API.
- Unknown routes on this instance return an **HTML page with status 200**, not a JSON 404. Anything calling `res.json()` before checking the body shape dies with `SyntaxError: Unexpected token '<'` instead of a usable error, which is why all three HTTP helpers go through `readApiResponse` (text first, then parse, then status).
- **Items cannot be a challenge prize.** The live challenge model (`GET /api/v3/models/challenge/paths`) has no item/reward field, and `POST /challenges/:id/selectWinner/:winnerId` takes no body. The only way to hand a user an item is out of band as admin: `PUT /api/v3/hall/heroes/:heroId` with `itemPath`/`itemVal` (e.g. `"itemPath": "items.pets.BearCub-Skeleton", "itemVal": 5`); valid paths come from `GET /api/v3/models/user/paths`. Not implemented here.
- Admin gating on this instance is the granular `permissions.*` object (`fullAccess`, `challengeAdmin`, `moderator`, `userSupport`, `accessControl`, `coupons`, `news`) — **not** "contributor tier 8 or higher" as apidoc.habitica.com claims. The admin account here has `permissions.fullAccess: true` and an empty `contributor` object.
- apidoc documents the create body as nested under a `challenge` object; the real API takes it **flat**, which is what `importChallenge` sends. `categories` is accepted on create and persists as `[{slug, name, _id}]` despite being entirely absent from the docs.
- Habitica lets a non-member create in the Tavern / a public guild, but a *private* guild or party requires the creating user to be a member — hence `--group` uses your `USER_ID`/`API_KEY`, not the admin's.
- There is no test/mock mode — every run makes real API calls against a live instance, with manual `sleep()` delays for rate-limiting. Confirm with the user before any `--delete` or write operation.
- No JSON schema file exists for challenge data; the schema is documented in `.claude/skills/create-challenge/reference.md` and implemented in `import_challenges.js` (`buildTaskPayload`, `mapCategories`, etc.).
- Tasks accept an inline `checklist` on create even though apidoc's `CreateChallengeTasks` body params don't list it (it lists only `collapseChecklist`) — same undocumented-but-accepted pattern as `categories`. Verified live: the items persist with generated ids. `buildChecklist` normalizes plain strings and `{text, completed}` objects. **Habits silently drop it** (no checklist in Habitica's habit model), so the importer warns and drops rather than letting items vanish.
- Habitica renders `notes`/`description` as markdown and **collapses single newlines into one paragraph**, so a hand-written bullet list inside `notes` renders as run-on text with the bullets buried mid-sentence. Multi-step tasks belong in `checklist` items or separate tasks; keep `notes` and `description` to one or two sentences. This is an authoring rule, not something the code enforces — it lives in `reference.md` under "Authoring guidance".
- `--list-challenges` reads with `dest.headers`, not admin creds — the admin isn't a member of the private guild and gets `404 Group not found` there, so listing a `--group` destination only works as `USER_ID`. Same reason `--delete` can't remove `--group` challenges.
- A global skill at `~/.claude/skills/habitica-challenge/SKILL.md` wraps this CLI so it can be driven from any directory. It is a thin pointer — it defers to `.claude/skills/create-challenge/reference.md` for the schema and to this file for gotchas, so keep those current rather than duplicating detail into the global skill.

## Code style (`import_challenges.js`)

- ESM only (`"type": "module"` in package.json) — use `import`/`export`, not `require`.
- 2-space indentation, double quotes, semicolons.
- `camelCase` for functions/variables; `UPPER_SNAKE_CASE` for module-level constants derived from env.
- Preserve the existing aligned `=`/`:` formatting style in config blocks and object literals (e.g. `const HOST      = process.env.HABITICA_HOST;`).
- `// --- Section Name ---` banner comments divide the file into logical regions — keep new code within the appropriate section rather than adding new top-level sections.
- Console output uses `✓`/`✗`/`⚠` prefixes for success/failure/warning — match this convention for any new CLI output.
- Bulk operations catch per-item errors and continue (track pass/fail counts) rather than aborting the whole run on one failure.
