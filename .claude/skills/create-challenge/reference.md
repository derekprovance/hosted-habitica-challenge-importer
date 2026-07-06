# Challenge JSON schema reference

Source of truth: `import_challenges.js` (`buildTaskPayload`, `importChallenge`, `mapCategories`) and `README.md`.

## Top-level challenge object

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `name` | string | yes | Full challenge name |
| `shortName` | string | yes | Short display name |
| `summary` | string | no | Defaults to `name` if omitted |
| `description` | string | no | Defaults to `""` |
| `prize` | number | no | Gems awarded; defaults to `0`. Note: public destinations (no flag / `--tavern`) require `prize >= 1`. |
| `categories` | string[] | no | Must be one of the instance's fixed category keys — Habitica ships a hardcoded category list with no API to add to it. Run `node import_challenges.js --list-categories` to print the current valid keys/names before picking; unknown slugs are silently dropped at import time with a console warning, not an error, so pre-checking here avoids losing categories silently. **Exception:** `habitica_official` is staff-reserved — applying it as a non-admin user (`--tavern`/`--group`) fails the entire create with `401 NotAuthorized: "You don't have the required privileges."`, so don't pick it unless creating as the admin. |
| `tasks` | array | no | See task types below; defaults to `[]` |

## Task objects (`tasks[]`)

Every task has these common fields:

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `type` | `"habit"` \| `"daily"` \| `"todo"` | yes | |
| `text` | string | yes | Task title |
| `notes` | string | no | Defaults to `""` |
| `priority` | number | no | Defaults to `1`. Habitica values: `0.1` Trivial, `1` Easy, `1.5` Medium, `2` Hard |

### `habit` — additional fields

| Field | Type | Default |
|---|---|---|
| `up` | boolean | `true` |
| `down` | boolean | `false` |

### `daily` — additional fields

| Field | Type | Default |
|---|---|---|
| `frequency` | `"daily"` \| `"weekly"` \| `"monthly"` \| `"yearly"` | `"daily"` |
| `everyX` | number | `1` |
| `startDate` | ISO date string | current time (set by the import script if omitted) |
| `repeat` | object | only used/needed when `frequency` is `"weekly"` |

`repeat` shape (all booleans, one per weekday):

```json
{ "su": false, "m": true, "t": false, "w": true, "th": false, "f": true, "s": false }
```

### `todo` — no additional fields beyond the common ones.

## Worked example

```json
{
  "name": "Morning Routine Challenge",
  "shortName": "MorningRoutine",
  "summary": "Build a consistent morning routine",
  "description": "Complete these tasks each morning to build momentum for the day.",
  "prize": 10,
  "categories": ["mental-health", "self-improvement"],
  "tasks": [
    { "type": "habit", "text": "Made the bed", "notes": "Small win, sets the tone", "up": true, "down": false, "priority": 1 },
    { "type": "daily", "text": "Morning stretch", "notes": "5 minutes", "frequency": "weekly", "everyX": 1, "repeat": { "su": true, "m": true, "t": true, "w": true, "th": true, "f": true, "s": true }, "priority": 1 },
    { "type": "todo", "text": "Set up habit tracker for the week", "notes": "One-time setup", "priority": 1.5 }
  ]
}
```

## Listing valid categories

```bash
node import_challenges.js --list-categories
```

Prints every valid category `key — name` pair for the configured instance, sorted by key, then exits. Run this before asking the user to choose categories in step 0 of `SKILL.md`.

## Import command

```bash
node import_challenges.js --file <path-to-json>
```

Pick the destination with a flag (target ids come from `.env`, not the command
line):

```bash
node import_challenges.js --file <path-to-json>            # public challenge in the Tavern, as admin
node import_challenges.js --file <path-to-json> --tavern   # Tavern, as your user (USER_ID/API_KEY)
node import_challenges.js --file <path-to-json> --group    # your GROUP_ID, as your user
```

Requires `.env` with `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY`, `TAVERN_GROUP_ID` set (see `.env.example`). `--tavern`/`--group` additionally need `USER_ID`/`API_KEY` (your credentials), and `--group` needs `GROUP_ID`.
