# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A single-file Node.js CLI (`import_challenges.js`) that imports/deletes Habitica challenges against a **self-hosted Habitica instance**, optionally sourcing challenge data live from habitica.com. This is a personal-use tool, not a library — there is no `src/`, `test/`, or build step.

## Commands

- Install: `npm install`
- Run: `node import_challenges.js [options]` (the `npm run import` script is equivalent but doesn't make passing flags convenient — prefer calling `node import_challenges.js` directly)
- `--file <path>` — import a challenge JSON file (single object or array)
- `--url <url>` — import a single challenge fetched live from a habitica.com challenge URL
- `--delete <id>` — delete one challenge by ID from the self-hosted instance (fetches it first to show its name)
- `--list-categories` — print the instance's valid category keys, then exit
- Lint: `npm run lint` (ESLint flat config, `eslint.config.js`)
- No test framework is configured in this repo.

## Required env vars (`.env`, gitignored — see `.env.example`)

- `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY` — always required (self-hosted instance).
- `TAVERN_GROUP_ID` — required for normal import; not required for `--delete` or `--list-categories`.
- `HABITICA_COM_USER_ID`, `HABITICA_COM_API_KEY` — only required for `--url` mode (public habitica.com API).

## Gotchas

- Running `node import_challenges.js` with **no flags** reads hardcoded filenames `take_this_challenges.json` and `additional_challenges.json`, which don't exist in this repo — it will throw `ENOENT`. Always use `--file <path>` (or the `create-challenge` skill) instead of the bare default.
- Habitica's challenge categories are a fixed set baked into the instance; there's no API to create new ones. Unknown category keys in JSON are **silently dropped** with only a `console.warn` — always run `--list-categories` first before picking categories for a new challenge.
- `--url` mode always fetches from the real public habitica.com API; writes always go to the configurable self-hosted `HABITICA_HOST`. These are two different Habitica deployments.
- There is no test/mock mode — every run makes real API calls against a live instance, with manual `sleep()` delays for rate-limiting. Confirm with the user before any `--delete` or write operation.
- No JSON schema file exists for challenge data; the schema is documented in `.claude/skills/create-challenge/reference.md` and implemented in `import_challenges.js` (`buildTaskPayload`, `mapCategories`, etc.).

## Code style (`import_challenges.js`)

- ESM only (`"type": "module"` in package.json) — use `import`/`export`, not `require`.
- 2-space indentation, double quotes, semicolons.
- `camelCase` for functions/variables; `UPPER_SNAKE_CASE` for module-level constants derived from env.
- Preserve the existing aligned `=`/`:` formatting style in config blocks and object literals (e.g. `const HOST      = process.env.HABITICA_HOST;`).
- `// --- Section Name ---` banner comments divide the file into logical regions — keep new code within the appropriate section rather than adding new top-level sections.
- Console output uses `✓`/`✗`/`⚠` prefixes for success/failure/warning — match this convention for any new CLI output.
- Bulk operations catch per-item errors and continue (track pass/fail counts) rather than aborting the whole run on one failure.
