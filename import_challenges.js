#!/usr/bin/env node
import { readFileSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { program, Option } from "commander";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));

config({ path: join(__dirname, ".env") });

// --- Config (from .env via --env-file) ---

const HOST      = normalizeHost(process.env.HABITICA_HOST);
const ADMIN_ID  = process.env.ADMIN_USER_ID;
const ADMIN_KEY = process.env.ADMIN_API_KEY;
const TAVERN_ID = process.env.TAVERN_GROUP_ID;
const GROUP_ID  = process.env.GROUP_ID;
const USER_ID   = process.env.USER_ID;
const USER_KEY  = process.env.API_KEY;
const COM_ID    = process.env.HABITICA_COM_USER_ID;
const COM_KEY   = process.env.HABITICA_COM_API_KEY;

// destination: "none" (delete/list) | "public" (admin→tavern) | "tavern" (user→tavern) | "group" (user→group)
function validateEnv({ requireCom = false, destination = "public" } = {}) {
  const required = ["HABITICA_HOST", "ADMIN_USER_ID", "ADMIN_API_KEY"];
  if (destination === "public" || destination === "tavern") required.push("TAVERN_GROUP_ID");
  if (destination === "group") required.push("GROUP_ID");
  if (destination === "tavern" || destination === "group") required.push("USER_ID", "API_KEY");
  if (requireCom) required.push("HABITICA_COM_USER_ID", "HABITICA_COM_API_KEY");
  const missing = required.filter((k) => !process.env[k]);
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

const USER_HEADERS = () => ({
  "Content-Type": "application/json",
  "x-api-user": USER_ID,
  "x-api-key": USER_KEY,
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

// Accepts a bare hostname ("example.com") or a full origin; always returns a
// scheme-qualified origin with no trailing slash so `${HOST}/api/v3/...` parses.
function normalizeHost(host) {
  if (!host) return host;
  const trimmed = host.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The prize drives a real gem transfer (`prize / 4` off the creator's balance), so a
// negative, fractional or non-numeric value would produce a nonsense balance write and an
// unusable challenge. Reject it here rather than sending it to the API.
function normalizePrize(prize) {
  if (prize === undefined || prize === null || prize === "") return 0;
  const n = typeof prize === "number" || typeof prize === "string" ? Number(prize) : NaN;
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`Invalid prize ${JSON.stringify(prize)} — must be a whole number of gems, 0 or more`);
  }
  return n;
}

// Read the body as text before deciding anything: a reverse-proxy 502/504 HTML page or an
// empty-bodied 401 isn't JSON, and parsing first turns a real HTTP status into a misleading
// `SyntaxError: Unexpected token '<'` — which then surfaces as the ✗ line for the challenge and
// hides what actually went wrong on a write.
async function readApiResponse(res) {
  const raw = await res.text();
  let json;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const detail = json ? JSON.stringify(json) : (raw.trim().slice(0, 200) || "(empty body)");
    throw new Error(`${res.status} ${res.statusText}: ${detail}`);
  }
  if (json === null) {
    throw new Error(`${res.status} ${res.statusText}: expected JSON, got ${raw.trim().slice(0, 200) || "(empty body)"}`);
  }
  return json.data;
}

async function apiPost(path, body, headers = ADMIN_HEADERS()) {
  const res = await fetch(`${HOST}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return readApiResponse(res);
}

async function apiPut(path, body, headers = ADMIN_HEADERS()) {
  const res = await fetch(`${HOST}${path}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(body),
  });
  return readApiResponse(res);
}

async function apiFetch(url, headers) {
  const res = await fetch(url, { headers });
  return readApiResponse(res);
}

// --- Single-challenge operations (list / delete) ---

// Uses `dest.headers`, not admin creds: the admin isn't a member of a private guild and
// gets a 404 there, so listing a `--group` destination has to run as USER_ID.
async function listChallenges(dest) {
  const challenges = await apiFetch(`${HOST}/api/v3/challenges/groups/${dest.group}`, dest.headers);
  console.log(`Challenges in group ${dest.group} on ${HOST}:\n`);
  for (const c of challenges) {
    const leader = c.leader?.profile?.name || c.leader?._id || "?";
    const flags  = [`prize: ${c.prize}`, `members: ${c.memberCount}`, `by: ${leader}`];
    if (c.official) flags.push("official");
    console.log(`  ${c._id}  ${c.name}`);
    console.log(`    ${flags.join(", ")}`);
  }
  console.log(`\n${challenges.length} total.`);
}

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

// Habitica accepts an inline `checklist` on create even though apidoc omits it from the
// CreateChallengeTasks body params — verified against the live instance, same undocumented-but-
// accepted pattern as `categories` on the challenge itself. Habits have no checklist in the task
// model and drop it silently, so warn instead of letting the items disappear without a trace.
function buildChecklist(task) {
  if (task.checklist === undefined || task.checklist === null) return null;
  if (!Array.isArray(task.checklist)) {
    throw new Error(`Invalid checklist on "${task.text}" — must be an array of strings or { text } objects`);
  }
  if (task.checklist.length === 0) return null;
  if (task.type === "habit") {
    console.warn(`  ⚠ Dropped checklist on habit "${task.text}" — habits don't support checklists`);
    return null;
  }
  return task.checklist.map((item) => {
    const text = typeof item === "string" ? item : item && item.text;
    if (typeof text !== "string" || text.trim() === "") {
      throw new Error(`Invalid checklist item ${JSON.stringify(item)} on "${task.text}" — needs a non-empty text string`);
    }
    return { text, completed: typeof item === "object" && item.completed === true };
  });
}

function buildTaskPayload(task) {
  const base = {
    type: task.type,
    text: task.text,
    notes: task.notes || "",
    priority: task.priority || 1,
  };
  const checklist = buildChecklist(task);
  if (checklist) base.checklist = checklist;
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

// Habitica escrows the prize from the *creator's* gem balance at create time, and the
// prize is immutable afterwards — so any shortfall has to be covered before the create,
// not patched up later. `balance` is gems / 4.
async function readUserBalance() {
  const me = await apiFetch(`${HOST}/api/v3/user`, USER_HEADERS());
  return me.balance || 0;
}

async function ensurePrizeFunding(prizeGems) {
  const balance = await readUserBalance();
  const needed  = prizeGems / 4;

  // Compare in `balance` units, not gems: converting to gems first and rounding can round a
  // deficient balance up past the threshold, skip the top-up, and let the create fail with
  // CantAffordPrize — the exact failure this function exists to prevent.
  if (balance >= needed) return false;

  // `PUT /hall/heroes/:id` assigns `balance` absolutely — Habitica exposes no increment — so a
  // top-up is a read-modify-write, and writing `needed` over a balance that grew since the read
  // above would *destroy* the difference (a gem purchase mid-run, a concurrent import, a
  // subscription grant). Re-check immediately before the write and skip if the balance is already
  // covered. The remaining window is a single round trip and can't be closed without an atomic API.
  const atWrite = await readUserBalance();
  if (atWrite >= needed) return false;

  await apiPut(`/api/v3/hall/heroes/${USER_ID}`, { balance: needed }, ADMIN_HEADERS());

  // Confirm the top-up landed rather than trusting a 200: if it silently didn't, the create fails
  // afterwards with an opaque CantAffordPrize, which is a much harder failure to read.
  const after = await readUserBalance();
  if (after < needed) {
    throw new Error(`Prize funding did not take — balance is ${after * 4} gem(s), need ${needed * 4}`);
  }

  console.log(`  ⚠ Funded ${Math.ceil((needed - atWrite) * 4)} gem(s) from admin to cover the prize`);
  await sleep(200);
  return true;
}

async function importChallenge(challenge, label, dest) {
  try {
    const prize = normalizePrize(challenge.prize);
    const tasks = challenge.tasks || [];

    // Build the task payloads before anything irreversible happens. `buildTaskPayload` throws on
    // malformed input, and once the challenge exists its prize is escrowed and immutable — a throw
    // after the create would leave a paid-for, task-less challenge that `--delete` can't even
    // reach in a private guild. Same reason funding runs after this: gems shouldn't move for a
    // challenge whose tasks were never going to build.
    const taskPayloads = tasks.map(buildTaskPayload);

    if (dest.fundFromAdmin && prize > 0) {
      await ensurePrizeFunding(prize);
    }

    const payload = {
      name:        challenge.name,
      shortName:   challenge.shortName,
      summary:     challenge.summary || challenge.name,
      description: challenge.description || "",
      group:       dest.group,
      prize:       prize,
      categories:  await mapCategories(challenge.categories),
    };

    // `official` is admin-only; dropping it beats a hard 401 on the whole create.
    if (challenge.official === true) {
      if (dest.isAdmin) payload.official = true;
      else console.warn("  ⚠ \"official\" requires admin — skipping it on this destination");
    }

    const created = await apiPost("/api/v3/challenges", payload, dest.headers);

    const challengeId = created._id;

    if (taskPayloads.length > 0) {
      await sleep(200);
      await apiPost(`/api/v3/tasks/challenge/${challengeId}`, taskPayloads, dest.headers);
    }

    console.log(`✓ ${label} — id: ${challengeId}, tasks: ${tasks.length}, group: ${dest.group}`);
    return true;
  } catch (err) {
    console.error(`✗ ${label} — ${err.message}`);
    return false;
  }
}

// --- Import from list ---

async function importList(challenges, dest) {
  let passed = 0;
  let failed = 0;
  for (let i = 0; i < challenges.length; i++) {
    const label = `[${i + 1}/${challenges.length}] "${challenges[i].name}"`;
    const ok = await importChallenge(challenges[i], label, dest);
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
  .addOption(new Option("--group",       "Create challenges in GROUP_ID as USER_ID (private group)").conflicts(["tavern", "delete", "listCategories"]))
  .addOption(new Option("--tavern",      "Create challenges in TAVERN_GROUP_ID as USER_ID").conflicts(["group", "delete", "listCategories"]))
  .addOption(new Option("--delete <id>", "Delete a single challenge by ID from the self-hosted instance").conflicts(["url", "file", "group", "tavern", "listCategories", "listChallenges"]))
  .addOption(new Option("--list-categories", "Print the instance's valid challenge categories and exit").conflicts(["url", "file", "group", "tavern", "delete", "listChallenges"]))
  .addOption(new Option("--list-challenges", "List the challenges in the destination group and exit").conflicts(["url", "file", "delete", "listCategories"]))
  .addHelpText("after", `
Destinations (default = public challenge in the Tavern, created as the admin):
  --tavern   create in TAVERN_GROUP_ID as your user (USER_ID/API_KEY)
  --group    create in GROUP_ID as your user (USER_ID/API_KEY)

--list-challenges honours the same destination flags to pick which group to read.
Listing a private --group needs your own credentials; the admin can't see it.

Examples:
  node import_challenges.js --file my_challenges.json
  node import_challenges.js --file my_challenges.json --group
  node import_challenges.js --url https://habitica.com/challenges/7f5390b5-8703-48a8-9a28-829cc507b053 --tavern
  node import_challenges.js --delete 26e334d9-a25e-4f60-8314-27a4ea681156
  node import_challenges.js --list-categories
  node import_challenges.js --list-challenges --group`);

program.parse();
const { url: urlArg, file: fileArg, group: groupFlag, tavern: tavernFlag, delete: deleteArg, listCategories: listCategoriesFlag, listChallenges: listChallengesFlag } = program.opts();

async function main() {
  if (deleteArg) {
    validateEnv({ destination: "none" });
    await deleteChallenge(deleteArg);
    return;
  }

  if (listCategoriesFlag) {
    validateEnv({ destination: "none" });
    await listCategories();
    return;
  }

  const destination = groupFlag ? "group" : tavernFlag ? "tavern" : "public";
  validateEnv({ requireCom: !!urlArg, destination });

  const dest = groupFlag
    ? { group: GROUP_ID,  headers: USER_HEADERS(),  isAdmin: false, fundFromAdmin: true }
    : tavernFlag
      ? { group: TAVERN_ID, headers: USER_HEADERS(),  isAdmin: false, fundFromAdmin: true }
      : { group: TAVERN_ID, headers: ADMIN_HEADERS(), isAdmin: true,  fundFromAdmin: false };

  if (listChallengesFlag) {
    await listChallenges(dest);
    return;
  }

  if (urlArg) {
    const challenge = await fetchFromHabitica(urlArg);
    console.log(`Importing "${challenge.name}" to ${HOST}...\n`);
    await importChallenge(challenge, `"${challenge.name}"`, dest);
  } else if (fileArg) {
    const filePath = resolve(fileArg);
    const raw = JSON.parse(readFileSync(filePath, "utf8"));
    const challenges = Array.isArray(raw) ? raw : [raw];
    console.log(`Importing ${challenges.length} challenge(s) from ${fileArg} to ${HOST}...\n`);
    await importList(challenges, dest);
  } else {
    const files = ["take_this_challenges.json", "additional_challenges.json"];
    const challenges = files.flatMap((f) =>
      JSON.parse(readFileSync(join(__dirname, f), "utf8"))
    );
    console.log(`Importing ${challenges.length} challenges to ${HOST}...\n`);
    await importList(challenges, dest);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
