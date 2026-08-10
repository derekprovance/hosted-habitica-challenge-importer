---
name: create-challenge
description: Create a new Habitica challenge for this importer — walks through name/summary/prize/categories/tasks, builds a valid challenge JSON per the schema in import_challenges.js, and runs the import. Use when the user asks to create/add a new Habitica challenge or define challenge tasks (habits/dailies/todos).
---

# Create Challenge

Helps the user define a new Habitica challenge conversationally, builds the JSON, and imports it
into the live instance.

Read `reference.md` (same directory) for the field schema and the "Authoring guidance" rules
before building any JSON — don't guess field names, defaults, or category slugs. CLAUDE.md's
Gotchas cover the API behavior.

## Process

0. **Run `node import_challenges.js --list-categories` first.** Unknown category keys are silently
   dropped at import, so always present the real list when asking the user to pick.

1. **Gather details conversationally** — ask only for what's missing:
   - Top level: `name`, `shortName`, `summary`, `description`, `prize`, `categories` (from step 0's list)
   - **Destination** — settle it before the prize; it decides the prize rules and who owns the challenge
   - `tasks` — one or more, per the schema and authoring rules in `reference.md`

2. **Build a single JSON object** (one challenge at a time, not an array).

3. **Write it to the session scratchpad directory** — never into the repo.

4. **Show the JSON to the user** for a final look.

5. **Ask for confirmation**, then import with the user's destination flag:

   | Command | Where it lands | Created as | Prize |
   |---|---|---|---|
   | `node import_challenges.js --file <temp-path> --group` | private guild (`GROUP_ID`) | your user | `0` allowed |
   | `node import_challenges.js --file <temp-path> --tavern` | Tavern, public | your user | `>= 1` |
   | `node import_challenges.js --file <temp-path>` | Tavern, public | the admin | `>= 1`; `official: true` allowed |

   This writes to the live instance — never run it unprompted, and report the CLI's actual output
   (success line or error) rather than assuming success.

6. **Verify** with `node import_challenges.js --list-challenges [--group|--tavern]`.

7. For another challenge, repeat from step 1 with a fresh temp file.
