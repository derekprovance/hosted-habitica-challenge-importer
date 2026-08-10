# Challenge JSON schema reference

Source of truth: `import_challenges.js` (`buildTaskPayload`, `importChallenge`, `mapCategories`) and `README.md`.

## Top-level challenge object

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `name` | string | yes | Full challenge name |
| `shortName` | string | yes | Short display name |
| `summary` | string | no | Defaults to `name` if omitted |
| `description` | string | no | Defaults to `""` |
| `prize` | number | no | Gems awarded; defaults to `0`. Must be a **whole number ≥ 0** — anything else is rejected before the import call. Public destinations (no flag / `--tavern`) require `prize >= 1`. The prize is escrowed from the creator at create time and can never be edited afterwards — changing it means delete + recreate. You do **not** need to hold the gems yourself: on `--tavern`/`--group` the admin tops `USER_ID` up for the shortfall before creating. |
| `official` | boolean | no | Defaults to `false`. Marks the challenge as an official Habitica challenge. **Admin-only** — it is only sent on the no-flag (admin) path; on `--tavern`/`--group` it is dropped with a warning. Distinct from the `habitica_official` *category*. |
| `categories` | string[] | no | Must be one of the instance's fixed category keys — Habitica ships a hardcoded category list with no API to add to it. Run `node import_challenges.js --list-categories` to print the current valid keys/names before picking; unknown slugs are silently dropped at import time with a console warning, not an error, so pre-checking here avoids losing categories silently. **Exception:** `habitica_official` is staff-reserved — applying it as a non-admin user (`--tavern`/`--group`) fails the entire create with `401 NotAuthorized: "You don't have the required privileges."`, so don't pick it unless creating as the admin. |
| `tasks` | array | no | See task types below; defaults to `[]` |

## Task objects (`tasks[]`)

Every task has these common fields:

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `type` | `"habit"` \| `"daily"` \| `"todo"` | yes | |
| `text` | string | yes | Task title |
| `notes` | string | no | Defaults to `""`. Keep to **one or two sentences** — see "Authoring guidance" below |
| `priority` | number | no | Defaults to `1`. Habitica values: `0.1` Trivial, `1` Easy, `1.5` Medium, `2` Hard |
| `checklist` | array | no | Sub-steps shown as tickable boxes on the task. Accepts plain strings (`["Step one", "Step two"]`) or objects (`{ "text": "Step one", "completed": false }`) — the importer normalizes both. **`todo` and `daily` only**; Habitica's task model has no checklist on habits, so the importer warns and drops it there. Undocumented in apidoc but accepted on create (verified against the live instance). |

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

### `todo` — additional fields

| Field | Type | Default |
|---|---|---|
| `date` | ISO date string | none — omitted from the payload entirely if not set (no due date) |

## Authoring guidance

Habitica renders `notes` and `description` as markdown in a narrow card, and **single newlines
collapse into one paragraph**. A hand-rolled list inside `notes` therefore renders as a wall of
run-on text with the bullet characters buried mid-sentence — it does not look like a list to the
person reading the task.

So:

- **Never put a list inside `notes`.** If a task has multiple steps or options, express them as
  `checklist` items (one tickable box each) or split them into separate tasks. Pick checklist when
  the steps belong to one outing or sitting; pick separate tasks when each is its own occasion.
- **One task = one outing or work session.** Ticking a checklist item awards nothing in the moment;
  XP/gold land only when the whole card completes. So the card must be completable in a single
  outing/sitting, with the checklist as the things found or done *within* it. A checklist whose
  items are each their own trip means weeks with zero reward — restructure those into
  outing-sized cards (e.g. cluster waypoints into one walkable loop per card).
- **Each card is an isolated adventure.** Title + notes must stand alone — where to go, what to do,
  what counts as done — without the description explaining a system. Avoid numbered "Part I/II"
  sequencing unless order genuinely matters.
- **`notes` is one or two sentences.** It's the "why" or the one detail that isn't obvious from
  `text` — not a briefing. Anything longer belongs in checklist items.
- **`description` is one or two sentences.** It's the challenge's elevator pitch on the join
  screen, not a story. Resist multi-paragraph flavor text.
- **`text` carries the task.** A specific, concrete title beats a vague title plus a long note.

## Worked example

```json
{
  "name": "Morning Routine Challenge",
  "shortName": "MorningRoutine",
  "summary": "Build a consistent morning routine",
  "description": "Small morning wins, done daily. Nothing here takes more than ten minutes.",
  "prize": 10,
  "categories": ["mental_health", "self_improvement"],
  "tasks": [
    { "type": "habit", "text": "Made the bed", "notes": "Small win, sets the tone.", "up": true, "down": false, "priority": 1 },
    { "type": "daily", "text": "Morning stretch", "notes": "Five minutes, before coffee.", "frequency": "weekly", "everyX": 1, "repeat": { "su": true, "m": true, "t": true, "w": true, "th": true, "f": true, "s": true }, "priority": 1 },
    {
      "type": "todo",
      "text": "Set up the week's habit tracker",
      "notes": "One-time setup for the rest of the challenge.",
      "priority": 1.5,
      "checklist": [
        "Pick the three habits to track",
        "Put a reminder on the calendar",
        "Leave the tracker somewhere visible"
      ]
    }
  ]
}
```

Note the categories use underscores (`mental_health`), matching the keys `--list-categories`
actually prints — not hyphens.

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
