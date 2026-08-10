# Habitica Challenge Importer

A Node.js CLI tool for importing challenges into a self-hosted Habitica instance — either from local JSON files or directly from a habitica.com challenge URL.

## Prerequisites

- Node.js 18 or later
- npm

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example env file and fill in your credentials:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env`:

   - **Self-hosted instance**: The `HABITICA_HOST`, `ADMIN_USER_ID`, `ADMIN_API_KEY`, and `TAVERN_GROUP_ID` values are pre-filled for `quest.derek.pro`.
   - **Habitica.com credentials** (only needed for `--url` mode): Find these at [habitica.com/user/settings/api](https://habitica.com/user/settings/api). Copy your **User ID** and **API Token** into `HABITICA_COM_USER_ID` and `HABITICA_COM_API_KEY`.
   - **Your user credentials + group** (needed for the `--tavern` / `--group` destinations): set `USER_ID` and `API_KEY` to your own Habitica credentials, and `GROUP_ID` to your guild/party id (see [Destination: public / tavern / group](#destination-public--tavern--group)).

## Usage

```bash
node import_challenges.js [options]
```

### Bulk JSON import (default)

Imports all challenges from `take_this_challenges.json` and `additional_challenges.json`:

```bash
node import_challenges.js
```

### Import from a specific JSON file

```bash
node import_challenges.js --file my_challenges.json
```

The JSON file can be a single challenge object or an array of challenges. See `take_this_challenges.json` for the expected format.

### Destination: public / tavern / group

Every import (`--file`, `--url`, or the default files) targets one of three
destinations, chosen by a flag. The target group ids and user credentials come
from `.env` — you don't pass ids on the command line.

| Flag | Where it's created | Created as |
|---|---|---|
| *(none)* | Tavern (`TAVERN_GROUP_ID`) — a **public** challenge | admin (`ADMIN_*`) |
| `--tavern` | Tavern (`TAVERN_GROUP_ID`) | you (`USER_ID` / `API_KEY`) |
| `--group` | your guild/party (`GROUP_ID`) | you (`USER_ID` / `API_KEY`) |

```bash
node import_challenges.js --file my_challenges.json --group     # into your GROUP_ID
node import_challenges.js --file my_challenges.json --tavern    # into the Tavern, as you
node import_challenges.js --file my_challenges.json             # public Tavern challenge, as admin
```

Notes:
- Public challenges (the no-flag default and `--tavern`) require a `prize` of at
  least **1 gem** — Habitica rejects a `prize` of `0` in the Tavern.
- You don't need to hold the prize gems yourself. Habitica charges the prize to
  whoever creates the challenge, so on `--tavern`/`--group` the tool tops your
  `USER_ID` up from the admin's balance for the shortfall before creating. The
  no-flag path already pays from the admin.
- The prize is locked in at creation — Habitica has no endpoint to edit it, so
  changing a prize means deleting the challenge and recreating it.
- `official: true` is admin-only. It's sent on the no-flag path and dropped with
  a warning on `--tavern`/`--group`.
- `--tavern` and `--group` create the challenge (and attach its tasks, since only
  the creator can) as `USER_ID`/`API_KEY`. Creating in a private guild/party
  requires that user to be a member of it, so use your own credentials.
- The tool errors up front if the env vars a destination needs are missing (e.g.
  `--group` with no `GROUP_ID`).

### Import from a habitica.com URL

```bash
node import_challenges.js --url https://habitica.com/challenges/7f5390b5-8703-48a8-9a28-829cc507b053
```

Requires `HABITICA_COM_USER_ID` and `HABITICA_COM_API_KEY` to be set in `.env`.

### Delete a single challenge

Add `--delete <id>` to remove one challenge from the self-hosted instance by its ID:

```bash
node import_challenges.js --delete 26e334d9-a25e-4f60-8314-27a4ea681156
```

### List valid categories

```bash
node import_challenges.js --list-categories
```

Prints the instance's fixed set of valid challenge categories (`key — name`) and exits. Categories are baked into Habitica's content and can't be created via the API — use this to see what's actually available before setting `categories` in your JSON.

### List existing challenges

```bash
node import_challenges.js --list-challenges            # Tavern, read as the admin
node import_challenges.js --list-challenges --group    # your GROUP_ID, read as you
node import_challenges.js --list-challenges --tavern   # Tavern, read as you
```

Prints each challenge's id, name, prize, member count and leader for the destination group, then
exits. It takes the same destination flags as an import. Listing a **private** guild requires your
own credentials (`--group`) — the admin isn't a member and gets `404 Group not found`.

## JSON Challenge Format

See `take_this_challenges.json` for full examples. The expected shape:

```json
[
  {
    "name": "Challenge Name",
    "shortName": "ShortName",
    "summary": "One-line summary",
    "description": "Full description",
    "prize": 10,
    "official": false,
    "categories": ["mental-health", "self-improvement"],
    "tasks": [
      { "type": "habit",  "text": "Task name", "notes": "Details", "up": true, "down": false, "priority": 1 },
      { "type": "daily",  "text": "Task name", "notes": "Details", "frequency": "weekly", "everyX": 1, "repeat": { "su": true, "m": false, "t": false, "w": false, "th": false, "f": false, "s": false }, "priority": 1 },
      { "type": "todo",   "text": "Task name", "notes": "Details", "priority": 1.5, "date": "2026-07-30" }
    ]
  }
]
```
