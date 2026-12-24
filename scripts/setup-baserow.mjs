#!/usr/bin/env node
/**
 * Family Account Manager – Baserow schema setup
 *
 * Idempotently creates (or completes missing parts of):
 *   workspace → database → tables → fields → relations → select options
 *   → default categories → database token (restricted to this database only)
 *
 * Safe to run repeatedly: existing tables/fields are detected and never created twice.
 * Tables and fields are recognised by their German AND English names, so re-running with a
 * different --lang never duplicates anything – the names of an existing install always win.
 *
 * Required (env or flags):
 *   BASEROW_URL            e.g. http://baserow or https://baserow.example.com
 *   BASEROW_ADMIN_EMAIL    email of your Baserow user
 *   BASEROW_ADMIN_PASSWORD password of your Baserow user (used for this run only, never stored)
 *
 * Optional:
 *   --lang de|en              language of table/field names, select options and default categories
 *                             (env BASEROW_SCHEMA_LANG, default: de). Ignored for an existing install,
 *                             which keeps its language.
 *   --workspace "Family"      workspace name (default: first existing one, otherwise "Family")
 *   --database  "..."         database name (default from schema/baserow-schema.json)
 *   --no-seed                 do not create the default categories
 *   --no-token                do not create a database token
 *   --write-env <path>        write/update the BASEROW_* variables directly in a .env file
 *   --dry-run                 only check and report, change nothing
 *
 * No npm dependencies required (Node >= 20).
 */
import { readFile, writeFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline/promises";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(await readFile(path.join(__dirname, "..", "schema", "baserow-schema.json"), "utf8"));

// ---------------------------------------------------------------- CLI ----
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
if (flag("help") || flag("h")) {
  const src = await readFile(fileURLToPath(import.meta.url), "utf8");
  console.log(src.split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
  process.exit(0);
}

const DRY = flag("dry-run");
const REQUESTED_LANG = (opt("lang") || process.env.BASEROW_SCHEMA_LANG || "de").trim().toLowerCase();
if (!["de", "en"].includes(REQUESTED_LANG)) {
  console.error(`Invalid language "${REQUESTED_LANG}" – use --lang de or --lang en.`);
  process.exit(1);
}
// Effective language: the requested one for a new install, the detected one for an existing install.
let LANG = REQUESTED_LANG;
const other = () => (LANG === "en" ? "de" : "en");
/** Name of a schema object (table, field, related field, category) in a given language. */
const nameIn = (x, lang) => (lang === "en" ? x.name_en ?? x.name : x.name);
/** Name in the effective language (used when creating things). */
const nm = (x) => nameIn(x, LANG);
/** All accepted spellings – effective language first. */
const names = (x) => [...new Set([nameIn(x, LANG), nameIn(x, other())])];
const optValue = (o) => (LANG === "en" ? o.value_en ?? o.value : o.value);
const optValues = (o) => [o.value, o.value_en].filter(Boolean);
/** Finds the first item whose name matches one of the accepted spellings (in order of preference). */
const findByNames = (list, x, pred = () => true) => {
  for (const n of names(x)) {
    const hit = list.find((i) => i.name === n && pred(i));
    if (hit) return hit;
  }
  return undefined;
};
const c = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};
const log = {
  step: (s) => console.log(`\n${c.bold(c.cyan("▸ " + s))}`),
  ok: (s) => console.log(`  ${c.green("✓")} ${s}`),
  add: (s) => console.log(`  ${c.green("+")} ${s}${DRY ? c.dim(" (dry-run)") : ""}`),
  warn: (s) => console.log(`  ${c.yellow("!")} ${s}`),
  err: (s) => console.error(`  ${c.red("✗")} ${s}`),
};

async function ask(question, { hidden = false } = {}) {
  if (!process.stdin.isTTY) return "";
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Do not echo the input
    rl._writeToOutput = function (str) {
      if (str.includes(question)) rl.output.write(str);
    };
  }
  const answer = await rl.question(question);
  rl.close();
  if (hidden) process.stdout.write("\n");
  return answer.trim();
}

let BASEROW_URL = (opt("url") || process.env.BASEROW_URL || "").replace(/\/+$/, "");
let EMAIL = opt("email") || process.env.BASEROW_ADMIN_EMAIL || "";
let PASSWORD = process.env.BASEROW_ADMIN_PASSWORD || "";
if (!BASEROW_URL) BASEROW_URL = (await ask("Baserow URL (e.g. http://localhost:8080): ")).replace(/\/+$/, "");
if (!EMAIL) EMAIL = await ask("Baserow admin email: ");
if (!PASSWORD) PASSWORD = await ask("Baserow password: ", { hidden: true });
if (!BASEROW_URL || !EMAIL || !PASSWORD) {
  log.err("BASEROW_URL, BASEROW_ADMIN_EMAIL and BASEROW_ADMIN_PASSWORD are required (env or interactive).");
  process.exit(1);
}

// --------------------------------------------------------------- HTTP ----
let JWT = "";
class ApiError extends Error {
  constructor(status, body, pathName) {
    super(`HTTP ${status} at ${pathName}: ${typeof body === "string" ? body.slice(0, 300) : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}
async function api(method, pathName, body) {
  const res = await fetch(`${BASEROW_URL}/api${pathName}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(JWT ? { Authorization: `JWT ${JWT}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError(res.status, data, pathName);
  return data;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --------------------------------------------------------------- Steps ----
async function authenticate() {
  log.step(`Signing in to ${BASEROW_URL}`);
  try {
    // Newer versions expect "email", older ones "username" – send both.
    const res = await api("POST", "/user/token-auth/", { email: EMAIL, username: EMAIL, password: PASSWORD });
    JWT = res.access_token || res.token;
    if (!JWT) throw new Error("No token in the response");
    log.ok(`Signed in as ${res.user?.first_name || EMAIL}`);
  } catch (e) {
    log.err(`Login failed: ${e.message}`);
    if (e.cause?.code === "ECONNREFUSED" || /fetch failed/.test(e.message))
      log.err("Baserow is not reachable – is BASEROW_URL correct and is the container running?");
    process.exit(1);
  }
}

async function ensureWorkspace() {
  log.step("Workspace");
  const wanted = opt("workspace");
  const workspaces = await api("GET", "/workspaces/");
  let ws = wanted ? workspaces.find((w) => w.name === wanted) : workspaces[0];
  if (ws) {
    log.ok(`Using workspace "${ws.name}" (ID ${ws.id})`);
    return ws;
  }
  const name = wanted || (LANG === "en" ? "Family" : "Familie");
  log.add(`Creating workspace "${name}"`);
  if (DRY) return { id: -1, name };
  ws = await api("POST", "/workspaces/", { name });
  return ws;
}

async function ensureDatabase(ws) {
  log.step("Database");
  const wanted = opt("database");
  const candidates = wanted ? [wanted] : [...new Set(LANG === "en" ? [schema.database_en, schema.database] : [schema.database, schema.database_en])].filter(Boolean);
  const apps = ws.id > 0 ? await api("GET", `/applications/workspace/${ws.id}/`) : [];
  let db;
  for (const n of candidates) if (!db) db = apps.find((a) => a.type === "database" && a.name === n);
  if (db) {
    log.ok(`Database "${db.name}" exists (ID ${db.id})`);
    return db;
  }
  const name = candidates[0];
  log.add(`Creating database "${name}"`);
  if (DRY) return { id: -1, name, tables: [] };
  db = await api("POST", `/applications/workspace/${ws.id}/`, { name, type: "database" });
  db.tables = db.tables || [];
  return db;
}

async function createTable(dbId, tableName, primaryName) {
  const payload = { name: tableName, data: [[primaryName]], first_row_header: true };
  try {
    return await api("POST", `/database/tables/database/${dbId}/`, payload);
  } catch (e) {
    // Newer versions: asynchronous only
    if (![400, 404, 405].includes(e.status)) throw e;
    const job = await api("POST", `/database/tables/database/${dbId}/async/`, payload);
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      const state = await api("GET", `/jobs/${job.id}/`);
      if (state.state === "finished") return state.table;
      if (state.state === "failed") throw new Error(`Table job failed: ${state.human_readable_error || ""}`);
    }
    throw new Error("Timeout while creating the table");
  }
}

/**
 * Detects the language of an existing install by counting names that only exist in one language
 * (tables first, then fields of the existing tables). Returns null for a new/empty install.
 */
async function detectLang(db) {
  const score = { de: 0, en: 0 };
  const count = (list, x) => {
    const de = nameIn(x, "de"), en = nameIn(x, "en");
    if (de === en) return;
    if (list.some((i) => i.name === de)) score.de++;
    if (list.some((i) => i.name === en)) score.en++;
  };
  const existingTables = db.tables || [];
  for (const key of schema.tableOrder) count(existingTables, schema.tables[key]);
  if (score.de === score.en) {
    // Table names are ambiguous (e.g. only "Accounts"/"System" exist) → look at the fields.
    for (const key of schema.tableOrder) {
      const def = schema.tables[key];
      const t = existingTables.find((x) => x.name === def.name || x.name === def.name_en);
      if (!t || t.id < 0) continue;
      const fields = await api("GET", `/database/fields/table/${t.id}/`);
      count(fields, def.primary);
      for (const f of def.fields) count(fields, f);
    }
  }
  if (score.de === score.en) return null;
  return score.de > score.en ? "de" : "en";
}

async function ensureTables(db) {
  log.step("Tables");
  const detected = (db.tables || []).length ? await detectLang(db) : null;
  if (detected) {
    log.ok(`Existing install uses ${detected === "en" ? "English" : "German"} names (BASEROW_SCHEMA_LANG=${detected})`);
    if (detected !== REQUESTED_LANG)
      log.warn(`Requested --lang ${REQUESTED_LANG}, but existing names win – missing parts are added in "${detected}".`);
    LANG = detected;
  } else {
    log.ok(`Schema language: ${LANG === "en" ? "English" : "German"} (BASEROW_SCHEMA_LANG=${LANG})`);
  }
  const tables = {};
  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    let t = findByNames(db.tables || [], def);
    if (t) {
      log.ok(`Table "${t.name}" exists (ID ${t.id})`);
    } else {
      log.add(`Creating table "${nm(def)}"`);
      t = DRY ? { id: -1, name: nm(def) } : await createTable(db.id, nm(def), nm(def.primary));
    }
    tables[key] = t;
  }
  return tables;
}

function fieldPayload(def, tables) {
  const p = { name: nm(def), type: def.type };
  switch (def.type) {
    case "single_select":
      p.select_options = def.options.map((o) => ({ value: optValue(o), color: o.color }));
      break;
    case "created_on":
    case "last_modified":
      Object.assign(p, { date_include_time: true, date_format: "EU", date_time_format: "24" });
      break;
    case "date":
      Object.assign(p, { date_include_time: true, date_format: "ISO", date_time_format: "24" });
      break;
    case "number":
      Object.assign(p, { number_decimal_places: 0, number_negative: false });
      break;
    case "link_row":
      p.link_row_table_id = tables[def.target].id;
      p.has_related_field = !!def.related;
      if (def.single) p.link_row_multiple_relationships = false;
      break;
  }
  return p;
}

async function ensureFields(tables) {
  log.step("Fields & relations");
  if (DRY && Object.values(tables).some((t) => t.id < 0)) {
    log.warn("Dry run: tables do not exist yet – field check skipped.");
    return;
  }
  const fieldCache = {};
  const loadFields = async (key) => (fieldCache[key] = await api("GET", `/database/fields/table/${tables[key].id}/`));

  for (const key of schema.tableOrder) await loadFields(key);

  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    console.log(c.dim(`  ── ${tables[key].name || nm(def)}`));
    let fields = fieldCache[key];

    // Name the primary field correctly (e.g. Baserow default "Name" → "Account name")
    const primary = fields.find((f) => f.primary);
    const wantedPrimary = nm(def.primary);
    if (primary && !names(def.primary).includes(primary.name)) {
      if (fields.some((f) => f.name === wantedPrimary && !f.primary)) {
        log.warn(`Primary field is called "${primary.name}", but "${wantedPrimary}" exists as a regular field – please check manually.`);
      } else {
        log.add(`Primary field "${primary.name}" → "${wantedPrimary}"`);
        if (!DRY) await api("PATCH", `/database/fields/${primary.id}/`, { name: wantedPrimary });
      }
    } else if (primary) {
      log.ok(`Primary field "${primary.name}"`);
    }

    for (const fdef of def.fields) {
      // Prefer a field of the expected type if both spellings exist (e.g. "Anbieter" link vs. reverse field).
      const existing = findByNames(fields, fdef, (f) => f.type === fdef.type && !f.primary) || findByNames(fields, fdef, (f) => !f.primary);
      if (existing) {
        if (existing.type !== fdef.type) {
          log.warn(`"${existing.name}" exists with type "${existing.type}" (expected "${fdef.type}") – left unchanged.`);
          continue;
        }
        if (fdef.type === "single_select") {
          // An option counts as present if it exists in either language.
          const have = new Set((existing.select_options || []).map((o) => o.value));
          const missing = fdef.options.filter((o) => !optValues(o).some((v) => have.has(v)));
          if (missing.length) {
            log.add(`"${existing.name}": adding options (${missing.map(optValue).join(", ")})`);
            if (!DRY)
              await api("PATCH", `/database/fields/${existing.id}/`, {
                select_options: [...existing.select_options, ...missing.map((o) => ({ value: optValue(o), color: o.color }))],
              });
          } else log.ok(`"${existing.name}"`);
        } else log.ok(`"${existing.name}"`);
        continue;
      }

      log.add(`Field "${nm(fdef)}" (${fdef.type}${fdef.target ? " → " + (tables[fdef.target].name || nm(schema.tables[fdef.target])) : ""})`);
      if (DRY) continue;

      let created;
      const payload = fieldPayload(fdef, tables);
      try {
        created = await api("POST", `/database/fields/table/${tables[key].id}/`, payload);
      } catch (e) {
        if (fdef.type === "link_row" && "link_row_multiple_relationships" in payload && e.status === 400) {
          // Older Baserow version does not know this option → retry without it
          delete payload.link_row_multiple_relationships;
          created = await api("POST", `/database/fields/table/${tables[key].id}/`, payload);
        } else if (e.status === 400 && ["number", "date", "created_on", "last_modified"].includes(fdef.type)) {
          // Unknown format option in this Baserow version → create with default values
          log.warn(`"${nm(fdef)}": format options rejected, creating with default values.`);
          created = await api("POST", `/database/fields/table/${tables[key].id}/`, {
            name: payload.name,
            type: payload.type,
            ...(fdef.type === "date" ? { date_include_time: true } : {}),
          });
        } else if (fdef.optional) {
          log.warn(`Optional field "${nm(fdef)}" could not be created (${e.status}) – the app uses the row ID instead.`);
          continue;
        } else throw e;
      }

      // Give the reverse field in the target table a meaningful name
      if (fdef.type === "link_row" && created.link_row_related_field_id && fdef.related) {
        const targetFields = await loadFields(fdef.target);
        const related = targetFields.find((f) => f.id === created.link_row_related_field_id);
        const wantedName = nm(fdef.related);
        const targetName = tables[fdef.target].name || nm(schema.tables[fdef.target]);
        if (related && related.name !== wantedName) {
          if (targetFields.some((f) => f.name === wantedName)) {
            log.warn(`Reverse field in "${targetName}" cannot be named "${wantedName}" (name taken) – it is called "${related.name}".`);
          } else {
            await api("PATCH", `/database/fields/${related.id}/`, { name: wantedName });
            log.add(`Reverse field "${targetName}.${wantedName}"`);
          }
        }
        await loadFields(fdef.target);
      }
      fields = await loadFields(key);
    }
  }

  // Report superfluous default fields from manually created tables (never delete them!)
  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    const known = new Set([...names(def.primary), ...def.fields.flatMap(names)]);
    for (const otherKey of schema.tableOrder)
      for (const f of schema.tables[otherKey].fields)
        if (f.type === "link_row" && f.target === key && f.related) names(f.related).forEach((n) => known.add(n));
    const extra = fieldCache[key].filter((f) => !known.has(f.name) && !f.primary).map((f) => f.name);
    if (extra.length) log.warn(`"${tables[key].name || nm(def)}" contains additional fields (${extra.join(", ")}) – harmless, they are ignored.`);
  }
}

async function seedCategories(tables) {
  if (flag("no-seed")) return;
  log.step("Default categories");
  if (tables.categories.id < 0) return log.warn("Dry run – skipped.");
  const res = await api("GET", `/database/rows/table/${tables.categories.id}/?user_field_names=true&size=200`);
  const catDef = schema.tables.categories;
  // Column names as they actually exist in Baserow (either language), falling back to the effective language.
  const fieldList = await api("GET", `/database/fields/table/${tables.categories.id}/`);
  const col = (def) => findByNames(fieldList, def)?.name || nm(def);
  const fieldName = (k) => col(catDef.fields.find((f) => f.key === k));
  const primaryCol = col(catDef.primary);
  // A category counts as present if it exists under its German or English name.
  const existing = new Set(res.results.map((r) => String(r[primaryCol] || "").trim().toLowerCase()).filter(Boolean));
  const missing = schema.seed.categories.filter((cat) => !names(cat).some((n) => existing.has(n.toLowerCase())));
  if (!missing.length) return log.ok(`All ${schema.seed.categories.length} categories present`);
  if (res.results.length > 0 && missing.length === schema.seed.categories.length) {
    return log.warn("Table already contains custom categories – default list is not inserted.");
  }
  log.add(`${missing.length} categories: ${missing.map(nm).join(", ")}`);
  if (DRY) return;
  await api("POST", `/database/rows/table/${tables.categories.id}/batch/?user_field_names=true`, {
    items: missing.map((cat) => ({
      [primaryCol]: nm(cat),
      [fieldName("description")]: LANG === "en" ? cat.description_en ?? cat.description : cat.description,
      [fieldName("icon")]: cat.icon,
      [fieldName("color")]: cat.color,
    })),
  });
}

async function ensureToken(ws, db) {
  if (flag("no-token")) return null;
  log.step("Database token");
  if (DRY || ws.id < 0) return log.warn("Dry run – no token created."), null;
  const name = `family-account-manager-${new Date().toISOString().slice(0, 10)}`;
  const token = await api("POST", "/database/tokens/", { name, workspace: ws.id });
  // Restrict permissions to exactly this database
  const scope = [["database", db.id]];
  try {
    await api("PATCH", `/database/tokens/${token.id}/`, {
      permissions: { create: scope, read: scope, update: scope, delete: scope },
    });
    log.ok(`Token "${name}" created – permissions: create/read/update/delete on "${db.name}" only`);
  } catch (e) {
    log.warn(`Token created, but permissions could not be restricted (${e.status}). Please check in Baserow under Settings → Database tokens.`);
  }
  return token.key;
}

async function writeEnv(file, values) {
  let content = "";
  try {
    await access(file);
    content = await readFile(file, "utf8");
  } catch {
    /* new file */
  }
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null) continue;
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}=.*$`, "m");
    content = re.test(content) ? content.replace(re, line) : content + (content && !content.endsWith("\n") ? "\n" : "") + line + "\n";
  }
  await writeFile(file, content, { mode: 0o600 });
  log.ok(`Values written to ${file}`);
}

// ---------------------------------------------------------------- Main ----
try {
  console.log(c.bold("\nFamily Account Manager – Baserow Setup") + (DRY ? c.yellow("  [DRY-RUN]") : ""));
  await authenticate();
  const ws = await ensureWorkspace();
  const db = await ensureDatabase(ws);
  const tables = await ensureTables(db);
  await ensureFields(tables);
  await seedCategories(tables);
  const tokenKey = await ensureToken(ws, db);

  const env = {
    BASEROW_ACCOUNTS_TABLE_ID: tables.accounts.id,
    BASEROW_PERSONS_TABLE_ID: tables.persons.id,
    BASEROW_CATEGORIES_TABLE_ID: tables.categories.id,
    BASEROW_PROVIDERS_TABLE_ID: tables.providers.id,
    BASEROW_SHARES_TABLE_ID: tables.shares.id,
    BASEROW_SYSTEM_TABLE_ID: tables.system.id,
    BASEROW_SCHEMA_LANG: LANG,
    ...(tokenKey ? { BASEROW_API_TOKEN: tokenKey } : {}),
  };

  log.step("Done");
  console.log("\n  Put these values into the dashboard's .env:\n");
  for (const [k, v] of Object.entries(env)) console.log(`    ${k}=${k === "BASEROW_API_TOKEN" ? c.yellow(v) : v}`);
  if (tokenKey) console.log(c.dim("\n  The token is shown only now. Treat it like a password."));

  const envFile = opt("write-env");
  if (envFile && !DRY) await writeEnv(envFile, env);
  console.log("");
} catch (e) {
  log.err(e.message);
  process.exit(1);
}
