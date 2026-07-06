#!/usr/bin/env node
import { readFileSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { program, Option } from "commander";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));

config({ path: join(__dirname, ".env") });

// --- Config (from .env via --env-file) ---

const HOST      = process.env.HABITICA_HOST;
const ADMIN_ID  = process.env.ADMIN_USER_ID;
const ADMIN_KEY = process.env.ADMIN_API_KEY;
const TAVERN_ID = process.env.TAVERN_GROUP_ID;
const COM_ID    = process.env.HABITICA_COM_USER_ID;
const COM_KEY   = process.env.HABITICA_COM_API_KEY;

function validateEnv({ requireCom = false, requireTavern = true } = {}) {
  const required = ["HABITICA_HOST", "ADMIN_USER_ID", "ADMIN_API_KEY"];
  if (requireTavern) required.push("TAVERN_GROUP_ID");
  const missing = required.filter((k) => !process.env[k]);
  if (requireCom) {
    if (!COM_ID) missing.push("HABITICA_COM_USER_ID");
    if (!COM_KEY) missing.push("HABITICA_COM_API_KEY");
  }
  if (missing.length) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    console.error("Ensure these are set in your .env file.");
    process.exit(1);
  }
}

const ADMIN_HEADERS = () => ({
  "Content-Type": "application/json",
  "x-api-user": ADMIN_ID,
  "x-api-key": ADMIN_KEY,
});

const COM_HEADERS = () => ({
  "Content-Type": "application/json",
  "x-api-user": COM_ID,
  "x-api-key": COM_KEY,
  "x-client": `${COM_ID}--habitica-importer`,
});

// --- Category resolution (dynamic, fetched from instance) ---

let _categoryOptions = null;

async function fetchCategoryOptions() {
  if (_categoryOptions) return _categoryOptions;
  const res = await fetch(`${HOST}/api/v3/content`, { headers: ADMIN_HEADERS() });
  const json = await res.json();
  if (!res.ok) throw new Error(`Failed to fetch content: ${res.status}`);
  _categoryOptions = json.data?.categoryOptions ?? [];
  return _categoryOptions;
}

async function getValidCategories() {
  const cats = await fetchCategoryOptions();
  return new Set(cats.map((c) => c.key));
}

async function mapCategories(cats) {
  const valid = await getValidCategories();
  return (cats || []).flatMap((c) => {
    if (typeof c !== "string") return [{ slug: c.slug, name: c.name || c.slug }];
    const slug = c.replace(/-/g, "_");
    if (!valid.has(slug)) {
      console.warn(`  ⚠ Unknown category "${c}" (normalized: "${slug}") — skipping`);
      return [];
    }
    return [{ slug, name: slug }];
  });
}

async function listCategories() {
  const cats = await fetchCategoryOptions();
  const sorted = [...cats].sort((a, b) => a.key.localeCompare(b.key));
  console.log(`Valid challenge categories on ${HOST}:\n`);
  for (const c of sorted) {
    console.log(`  ${c.key} — ${c.name || c.key}`);
  }
  console.log(`\n${sorted.length} total.`);
}

// --- Helpers ---

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiPost(path, body) {
  const res = await fetch(`${HOST}${path}`, {
    method: "POST",
    headers: ADMIN_HEADERS(),
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}: ${JSON.stringify(json)}`);
  }
  return json.data;
}

async function apiFetch(url, headers) {
  const res = await fetch(url, { headers });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}: ${JSON.stringify(json)}`);
  }
  return json.data;
}

// --- Delete a single challenge ---

async function deleteChallenge(id) {
  const challenge = await apiFetch(`${HOST}/api/v3/challenges/${id}`, ADMIN_HEADERS());
  console.log(`Deleting "${challenge.name}" (${id})...`);

  const del = await fetch(`${HOST}/api/v3/challenges/${id}`, {
    method: "DELETE",
    headers: ADMIN_HEADERS(),
  });
  const result = await del.json();
  if (del.ok) console.log(`  Deleted: "${challenge.name}"`);
  else throw new Error(`Failed to delete "${challenge.name}": ${JSON.stringify(result)}`);
}

// --- Task builder ---

function buildTaskPayload(task) {
  const base = {
    type: task.type,
    text: task.text,
    notes: task.notes || "",
    priority: task.priority || 1,
  };
  if (task.type === "habit") {
    base.up   = task.up   !== undefined ? task.up   : true;
    base.down = task.down !== undefined ? task.down : false;
  }
  if (task.type === "daily") {
    base.frequency = task.frequency || "daily";
    base.everyX    = task.everyX    || 1;
    base.startDate = task.startDate || new Date().toISOString();
    if (task.repeat) base.repeat = task.repeat;
  }
  if (task.type === "todo") {
    if (task.date) base.date = task.date;
  }
  return base;
}

// --- Import a single challenge object ---

async function importChallenge(challenge, label) {
  try {
    const created = await apiPost("/api/v3/challenges", {
      name:        challenge.name,
      shortName:   challenge.shortName,
      summary:     challenge.summary || challenge.name,
      description: challenge.description || "",
      group:       TAVERN_ID,
      prize:       challenge.prize || 0,
      categories:  await mapCategories(challenge.categories),
    });

    const challengeId = created._id;
    const tasks = challenge.tasks || [];

    if (tasks.length > 0) {
      await sleep(200);
      await apiPost(`/api/v3/tasks/challenge/${challengeId}`, tasks.map(buildTaskPayload));
    }

    console.log(`✓ ${label} — id: ${challengeId}, tasks: ${tasks.length}`);
    return true;
  } catch (err) {
    console.error(`✗ ${label} — ${err.message}`);
    return false;
  }
}

// --- Import from list ---

async function importList(challenges) {
  let passed = 0;
  let failed = 0;
  for (let i = 0; i < challenges.length; i++) {
    const label = `[${i + 1}/${challenges.length}] "${challenges[i].name}"`;
    const ok = await importChallenge(challenges[i], label);
    if (ok) passed++; else failed++;
    if (i < challenges.length - 1) await sleep(300);
  }
  console.log(`\nDone. ${passed} created, ${failed} failed.`);
}

// --- Fetch from habitica.com ---

async function fetchFromHabitica(url) {
  const match = url.match(/challenges\/([0-9a-f-]{36})/i);
  if (!match) {
    console.error("Could not parse challenge ID from URL. Expected format: https://habitica.com/challenges/{uuid}");
    process.exit(1);
  }
  const id = match[1];
  console.log(`Fetching challenge ${id} from habitica.com...`);

  const headers = COM_HEADERS();
  const challenge = await apiFetch(`https://habitica.com/api/v3/challenges/${id}`, headers);
  const tasks     = await apiFetch(`https://habitica.com/api/v3/tasks/challenge/${id}`, headers);

  return { ...challenge, tasks };
}

// --- CLI ---

program
  .name("import_challenges")
  .description("Import challenges into a self-hosted Habitica instance")
  .addOption(new Option("--url <url>",   "Import a single challenge from a habitica.com URL").conflicts(["file", "delete", "listCategories"]))
  .addOption(new Option("--file <path>", "Import from a specific JSON file (single object or array)").conflicts(["url", "delete", "listCategories"]))
  .addOption(new Option("--delete <id>", "Delete a single challenge by ID from the self-hosted instance").conflicts(["url", "file", "listCategories"]))
  .addOption(new Option("--list-categories", "Print the instance's valid challenge categories and exit").conflicts(["url", "file", "delete"]))
  .addHelpText("after", `
Examples:
  node import_challenges.js
  node import_challenges.js --url https://habitica.com/challenges/7f5390b5-8703-48a8-9a28-829cc507b053
  node import_challenges.js --file my_challenges.json
  node import_challenges.js --delete 26e334d9-a25e-4f60-8314-27a4ea681156
  node import_challenges.js --list-categories`);

program.parse();
const { url: urlArg, file: fileArg, delete: deleteArg, listCategories: listCategoriesFlag } = program.opts();

async function main() {
  if (deleteArg) {
    validateEnv({ requireTavern: false });
    await deleteChallenge(deleteArg);
    return;
  }

  if (listCategoriesFlag) {
    validateEnv({ requireTavern: false });
    await listCategories();
    return;
  }

  validateEnv({ requireCom: !!urlArg });

  if (urlArg) {
    const challenge = await fetchFromHabitica(urlArg);
    console.log(`Importing "${challenge.name}" to ${HOST}...\n`);
    await importChallenge(challenge, `"${challenge.name}"`);
  } else if (fileArg) {
    const filePath = resolve(fileArg);
    const raw = JSON.parse(readFileSync(filePath, "utf8"));
    const challenges = Array.isArray(raw) ? raw : [raw];
    console.log(`Importing ${challenges.length} challenge(s) from ${fileArg} to ${HOST}...\n`);
    await importList(challenges);
  } else {
    const files = ["take_this_challenges.json", "additional_challenges.json"];
    const challenges = files.flatMap((f) =>
      JSON.parse(readFileSync(join(__dirname, f), "utf8"))
    );
    console.log(`Importing ${challenges.length} challenges to ${HOST}...\n`);
    await importList(challenges);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
