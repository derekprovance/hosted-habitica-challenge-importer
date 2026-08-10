# Challenge JSON schema reference

Source of truth: `import_challenges.js` (`buildTaskPayload`, `importChallenge`, `mapCategories`). Workflow and API gotchas live in the repo's `CLAUDE.md`.

## Top-level challenge object

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `name` | string | yes | Full challenge name |
| `shortName` | string | yes | Short display name |
| `summary` | string | no | Defaults to `name` if omitted |
| `description` | string | no | Defaults to `""` |
| `prize` | number | no | Gems awarded; defaults to `0`. Whole number ≥ 0 (validated before import). Public destinations (no flag / `--tavern`) require `>= 1`. Immutable after create, and you don't need to hold the gems yourself — see CLAUDE.md gotchas (admin top-up, delete-refunds). |
| `official` | boolean | no | Defaults to `false`. **Admin-only** — sent on the no-flag path, dropped with a warning on `--tavern`/`--group`. Distinct from the `habitica_official` *category*. |
| `categories` | string[] | no | Keys from the instance's fixed list — see "Listing valid categories" below. **`habitica_official` is staff-reserved**: as a non-admin it fails the whole create with `401 NotAuthorized`. |
| `tasks` | array | no | See task types below; defaults to `[]` |

## Task objects (`tasks[]`)

Common fields:

| Field | Type | Required | Notes / default |
|---|---|---|---|
| `type` | `"habit"` \| `"daily"` \| `"todo"` | yes | |
| `text` | string | yes | Task title |
| `notes` | string | no | Defaults to `""`. One or two sentences — see "Authoring guidance" |
| `priority` | number | no | Defaults to `1`. Habitica values: `0.1` Trivial, `1` Easy, `1.5` Medium, `2` Hard |
| `checklist` | array | no | Tickable sub-steps. Plain strings or `{ "text": "...", "completed": false }` objects — the importer normalizes both. **`todo`/`daily` only**; habits have no checklist model, so the importer warns and drops it there. Undocumented in apidoc but accepted on create (verified live). |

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
| `repeat` | object | only needed when `frequency` is `"weekly"` |

`repeat` shape (all booleans, one per weekday):

```json
{ "su": false, "m": true, "t": false, "w": true, "th": false, "f": true, "s": false }
```

### `todo` — additional fields

| Field | Type | Default |
|---|---|---|
| `date` | ISO date string | none — omitted from the payload entirely if not set (no due date) |

## Authoring guidance

Habitica renders `notes`/`description` as markdown in a narrow card and **collapses single
newlines**, so a hand-written list inside `notes` renders as one run-on paragraph.

- **Never put a list inside `notes`.** Multiple steps become `checklist` items or separate tasks.
- **One task = one outing or work session.** Checklist ticks award nothing in the moment — XP/gold
  land only when the card completes — so a card must be finishable in a single trip or sitting,
  with the checklist as the things found or done *within* it. If each item would be its own trip,
  restructure into outing-sized cards (e.g. one walkable loop per card). **Checklist items are the
  fun** — things to find or notice ("one vegetable you can't name"), not administrative sub-steps;
  the rewards are pacing, not the point.
- **Each card stands alone.** Title + notes say where to go, what to do, what counts as done. No
  "Part I/II" sequencing unless order genuinely matters. A real-world gate (a season, a Saturday)
  is welcome — state it in the notes, so an unchecked card reads as anticipation, not a stall.
- **`notes` is one or two sentences** — the one detail not obvious from `text`.
- **`description` is one or two sentences** — an elevator pitch, not a story.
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

Category keys use underscores (`mental_health`), matching what `--list-categories` prints — not hyphens.

## Listing valid categories

```bash
node import_challenges.js --list-categories
```

Prints every valid `key — name` pair for the instance, then exits. Categories are a fixed set with
no API to add more, and unknown keys are silently dropped at import — always run this before
picking categories.

## Import command

```bash
node import_challenges.js --file <path-to-json>            # public Tavern challenge, as admin
node import_challenges.js --file <path-to-json> --tavern   # Tavern, as your user (USER_ID/API_KEY)
node import_challenges.js --file <path-to-json> --group    # your GROUP_ID, as your user
```

Target ids and credentials come from `.env`, not the command line (see `.env.example`; required
vars per destination are listed in CLAUDE.md).
