---
name: create-challenge
description: Create a new Habitica challenge for this importer — walks through name/summary/prize/categories/tasks, builds a valid challenge JSON per the schema in import_challenges.js, and runs the import. Use when the user asks to create/add a new Habitica challenge or define challenge tasks (habits/dailies/todos).
---

# Create Challenge

Helps the user define a new Habitica challenge conversationally, builds the JSON object `import_challenges.js` expects, and imports it into the live instance.

Read `reference.md` in this skill directory for the full field schema, task-type rules, priority values, and the `repeat` object shape before building the JSON — don't guess at field names or defaults.

## Process

0. **Get the real category list first.** Run `node import_challenges.js --list-categories` from the repo root and note the returned keys. Habitica's categories are a fixed set baked into the instance's content — there is no API to create new ones, and passing a slug that isn't in this list gets silently dropped at import time (only a console warning, no error). Do this before asking the user anything about categories.

1. **Gather details conversationally.** Ask only for what's missing — don't re-ask for things the user already gave you:
   - Top level: `name`, `shortName`, `summary`, `description`, `prize` (gems), `categories` (must be chosen from the list printed by `--list-categories` in step 0 — present that list to the user and let them pick, rather than guessing hyphenated slugs like `adventure` or `social` that may not exist), and optionally `official` (admin-only, see step 5)
   - `tasks`: one or more, each with a `type` (`habit` / `daily` / `todo`) and that type's fields (see `reference.md`)
   - The destination (step 5) — it decides the prize rules and who owns the challenge, so settle it before picking a `prize`.

2. **Build a single JSON object** (not an array — `--file` accepts a single object or an array, but one challenge at a time here) matching the schema in `reference.md`.

   Follow the "Authoring guidance" section of `reference.md`. The rules that get broken most often:

   - `description` and each `notes` are **one or two sentences**. Not a paragraph, not flavor prose.
   - **Multi-step tasks use `checklist` items or become separate tasks** — never a bulleted list
     written inside `notes`. Habitica collapses single newlines, so an inline list renders as one
     run-on blob of text.
   - Checklists work on `todo` and `daily` only; on a `habit` the importer warns and drops them.

3. **Write it to a temp file** in the session scratchpad directory (not committed to the repo — this flow is about creating the live challenge, not maintaining a checked-in JSON library).

4. **Show the built JSON to the user** for a final look before doing anything live.

5. **Ask for confirmation**, then run the import with the destination flag the user chose:

   | Command | Where it lands | Created as | Prize rules |
   |---|---|---|---|
   | `node import_challenges.js --file <temp-path> --group` | private guild (`GROUP_ID`) | your user | `0` allowed |
   | `node import_challenges.js --file <temp-path> --tavern` | Tavern, public | your user | must be `>= 1` |
   | `node import_challenges.js --file <temp-path>` | Tavern, public | the admin | must be `>= 1`; `official: true` allowed |

   On `--group`/`--tavern` you don't need to hold the prize gems — the admin tops your account up for the shortfall before creating. `official: true` only applies on the no-flag admin path; elsewhere it's dropped with a warning.

   This POSTs to the live Habitica instance (`quest.derek.pro`) — always confirm first, never run it unprompted. Report the CLI's actual output (success line with challenge id/task count, or the error) back to the user rather than assuming success.

6. **Check the result** with `node import_challenges.js --list-challenges [--group|--tavern]`, which lists the destination group's challenges with their ids. Note that the prize is immutable after creation, and `--delete` runs as the admin so it *cannot* remove a `--group` challenge in the private guild.

7. If the user wants to create another challenge, repeat from step 1 with a fresh temp file.
