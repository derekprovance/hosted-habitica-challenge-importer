# Habitica Challenge Importer

A Node.js CLI for importing challenges into a self-hosted Habitica instance — from local JSON files or straight from a habitica.com challenge URL.

## Prerequisites

- Node.js 18 or later
- npm

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example env file:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env`:

   - **Self-hosted instance**: `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY`, and `TAVERN_GROUP_ID` are pre-filled for `quest.derek.pro`.
   - **Habitica.com credentials** (only for `--url` mode): copy your User ID and API Token from [habitica.com/user/settings/api](https://habitica.com/user/settings/api) into `HABITICA_COM_USER_ID` / `HABITICA_COM_API_KEY`.
   - **Your user credentials + group** (for `--tavern` / `--group`): set `USER_ID` / `API_KEY` to your own credentials and `GROUP_ID` to your guild/party id.

## Usage

### Import from a JSON file

```bash
node import_challenges.js --file my_challenges.json
```

The file can be a single challenge object or an array — see [JSON Challenge Format](#json-challenge-format).

> Running with **no `--file`** falls back to two legacy filenames (`take_this_challenges.json`, `additional_challenges.json`) that aren't in this repo, and fails with `ENOENT`. Always pass `--file`.

### Destination: public / tavern / group

Every import targets one of three destinations, chosen by flag. Group ids and credentials come from `.env` — nothing is passed on the command line.

| Flag | Where it's created | Created as |
|---|---|---|
| *(none)* | Tavern (`TAVERN_GROUP_ID`) — a **public** challenge | admin (`ADMIN_*`) |
| `--tavern` | Tavern (`TAVERN_GROUP_ID`) | you (`USER_ID` / `API_KEY`) |
| `--group` | your guild/party (`GROUP_ID`) | you (`USER_ID` / `API_KEY`) |

Notes:

- Public challenges (no-flag and `--tavern`) require a `prize` of at least **1 gem**; a private `--group` challenge can be `0`.
- You don't need to hold the prize gems — on `--tavern`/`--group` the tool tops your `USER_ID` up from the admin's balance before creating. The prize is locked at creation; changing it means delete and recreate.
- Creating in a private guild/party requires the creator to be a member, which is why `--tavern`/`--group` act as your `USER_ID` (they also attach the tasks — only the creator can). The tool errors up front if a destination's env vars are missing.

### Import from a habitica.com URL

```bash
node import_challenges.js --url https://habitica.com/challenges/7f5390b5-8703-48a8-9a28-829cc507b053
```

Requires `HABITICA_COM_USER_ID` / `HABITICA_COM_API_KEY` in `.env`.

### Delete a single challenge

```bash
node import_challenges.js --delete 26e334d9-a25e-4f60-8314-27a4ea681156
```

### List valid categories

```bash
node import_challenges.js --list-categories
```

Prints the instance's fixed set of challenge categories (`key — name`). Categories can't be created via the API — check this before setting `categories` in your JSON.

### List existing challenges

```bash
node import_challenges.js --list-challenges            # Tavern, read as the admin
node import_challenges.js --list-challenges --group    # your GROUP_ID, read as you
node import_challenges.js --list-challenges --tavern   # Tavern, read as you
```

Prints each challenge's id, name, prize, member count and leader. Listing a **private** guild requires your own credentials (`--group`) — the admin isn't a member and gets `404 Group not found`.

## JSON Challenge Format

The full schema (all fields, defaults, task types) is documented in `.claude/skills/create-challenge/reference.md`. The shape:

```json
[
  {
    "name": "Challenge Name",
    "shortName": "ShortName",
    "summary": "One-line summary",
    "description": "Full description",
    "prize": 10,
    "official": false,
    "categories": ["mental_health", "self_improvement"],
    "tasks": [
      { "type": "habit",  "text": "Task name", "notes": "Details", "up": true, "down": false, "priority": 1 },
      { "type": "daily",  "text": "Task name", "notes": "Details", "frequency": "weekly", "everyX": 1, "repeat": { "su": true, "m": false, "t": false, "w": false, "th": false, "f": false, "s": false }, "priority": 1 },
      { "type": "todo",   "text": "Task name", "notes": "Details", "priority": 1.5, "date": "2026-07-30" }
    ]
  }
]
```

Category keys come from `--list-categories` and use underscores (`mental_health`), not hyphens.
