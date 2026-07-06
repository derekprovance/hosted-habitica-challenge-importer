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
    "categories": ["mental-health", "self-improvement"],
    "tasks": [
      { "type": "habit",  "text": "Task name", "notes": "Details", "up": true, "down": false, "priority": 1 },
      { "type": "daily",  "text": "Task name", "notes": "Details", "frequency": "weekly", "everyX": 1, "repeat": { "su": true, "m": false, "t": false, "w": false, "th": false, "f": false, "s": false }, "priority": 1 },
      { "type": "todo",   "text": "Task name", "notes": "Details", "priority": 1.5, "date": "2026-07-30" }
    ]
  }
]
```
