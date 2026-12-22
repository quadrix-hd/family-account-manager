#!/usr/bin/env node
/**
 * Family Account Manager – Baserow Schema Setup
 *
 * Legt idempotent an (bzw. ergänzt fehlende Teile):
 *   Workspace → Datenbank → Tabellen → Felder → Relationen → Select-Optionen
 *   → Standard-Kategorien → Datenbank-Token (nur auf diese Datenbank beschränkt)
 *
 * Mehrfach ausführbar: existierende Tabellen/Felder werden erkannt und nicht doppelt angelegt.
 *
 * Benötigt (ENV oder Flags):
 *   BASEROW_URL            z. B. http://baserow  bzw. https://baserow.example.com
 *   BASEROW_ADMIN_EMAIL    E-Mail deines Baserow-Users
 *   BASEROW_ADMIN_PASSWORD Passwort deines Baserow-Users (nur für diesen Lauf, wird nicht gespeichert)
 *
 * Optional:
 *   --workspace "Familie"     Workspace-Name (Default: erster vorhandener, sonst "Familie")
 *   --database  "..."         Datenbankname (Default aus schema/baserow-schema.json)
 *   --no-seed                 Keine Standard-Kategorien anlegen
 *   --no-token                Keinen Datenbank-Token erzeugen
 *   --write-env <pfad>        BASEROW_* Variablen direkt in eine .env-Datei schreiben/aktualisieren
 *   --dry-run                 Nur prüfen und anzeigen, nichts ändern
 *
 * Läuft ohne npm-Abhängigkeiten (Node >= 20).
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
    // Eingabe nicht ausgeben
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
if (!BASEROW_URL) BASEROW_URL = (await ask("Baserow-URL (z. B. http://localhost:8080): ")).replace(/\/+$/, "");
if (!EMAIL) EMAIL = await ask("Baserow Admin-E-Mail: ");
if (!PASSWORD) PASSWORD = await ask("Baserow Passwort: ", { hidden: true });
if (!BASEROW_URL || !EMAIL || !PASSWORD) {
  log.err("BASEROW_URL, BASEROW_ADMIN_EMAIL und BASEROW_ADMIN_PASSWORD werden benötigt (ENV oder interaktiv).");
  process.exit(1);
}

// --------------------------------------------------------------- HTTP ----
let JWT = "";
class ApiError extends Error {
  constructor(status, body, pathName) {
    super(`HTTP ${status} bei ${pathName}: ${typeof body === "string" ? body.slice(0, 300) : JSON.stringify(body)}`);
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

// ------------------------------------------------------------ Schritte ----
async function authenticate() {
  log.step(`Anmelden an ${BASEROW_URL}`);
  try {
    // Neuere Versionen erwarten "email", ältere "username" – beides mitschicken.
    const res = await api("POST", "/user/token-auth/", { email: EMAIL, username: EMAIL, password: PASSWORD });
    JWT = res.access_token || res.token;
    if (!JWT) throw new Error("Kein Token in der Antwort");
    log.ok(`Angemeldet als ${res.user?.first_name || EMAIL}`);
  } catch (e) {
    log.err(`Login fehlgeschlagen: ${e.message}`);
    if (e.cause?.code === "ECONNREFUSED" || /fetch failed/.test(e.message))
      log.err("Baserow nicht erreichbar – stimmt BASEROW_URL und läuft der Container?");
    process.exit(1);
  }
}

async function ensureWorkspace() {
  log.step("Workspace");
  const wanted = opt("workspace");
  const workspaces = await api("GET", "/workspaces/");
  let ws = wanted ? workspaces.find((w) => w.name === wanted) : workspaces[0];
  if (ws) {
    log.ok(`Verwende Workspace "${ws.name}" (ID ${ws.id})`);
    return ws;
  }
  const name = wanted || "Familie";
  log.add(`Lege Workspace "${name}" an`);
  if (DRY) return { id: -1, name };
  ws = await api("POST", "/workspaces/", { name });
  return ws;
}

async function ensureDatabase(ws) {
  log.step("Datenbank");
  const name = opt("database") || schema.database;
  const apps = ws.id > 0 ? await api("GET", `/applications/workspace/${ws.id}/`) : [];
  let db = apps.find((a) => a.type === "database" && a.name === name);
  if (db) {
    log.ok(`Datenbank "${name}" existiert (ID ${db.id})`);
    return db;
  }
  log.add(`Lege Datenbank "${name}" an`);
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
    // Neuere Versionen: nur noch asynchron
    if (![400, 404, 405].includes(e.status)) throw e;
    const job = await api("POST", `/database/tables/database/${dbId}/async/`, payload);
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      const state = await api("GET", `/jobs/${job.id}/`);
      if (state.state === "finished") return state.table;
      if (state.state === "failed") throw new Error(`Tabellen-Job fehlgeschlagen: ${state.human_readable_error || ""}`);
    }
    throw new Error("Timeout beim Anlegen der Tabelle");
  }
}

async function ensureTables(db) {
  log.step("Tabellen");
  const tables = {};
  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    let t = (db.tables || []).find((x) => x.name === def.name);
    if (t) {
      log.ok(`Tabelle "${def.name}" existiert (ID ${t.id})`);
    } else {
      log.add(`Lege Tabelle "${def.name}" an`);
      t = DRY ? { id: -1, name: def.name } : await createTable(db.id, def.name, def.primary.name);
    }
    tables[key] = t;
  }
  return tables;
}

function fieldPayload(def, tables) {
  const p = { name: def.name, type: def.type };
  switch (def.type) {
    case "single_select":
      p.select_options = def.options.map((o) => ({ value: o.value, color: o.color }));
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
  log.step("Felder & Relationen");
  if (DRY && Object.values(tables).some((t) => t.id < 0)) {
    log.warn("Dry-run: Tabellen existieren noch nicht – Feldprüfung übersprungen.");
    return;
  }
  const fieldCache = {};
  const loadFields = async (key) => (fieldCache[key] = await api("GET", `/database/fields/table/${tables[key].id}/`));

  for (const key of schema.tableOrder) await loadFields(key);

  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    console.log(c.dim(`  ── ${def.name}`));
    let fields = fieldCache[key];

    // Primärfeld korrekt benennen (z. B. Baserow-Default "Name" → "Account-Name")
    const primary = fields.find((f) => f.primary);
    if (primary && primary.name !== def.primary.name) {
      if (fields.some((f) => f.name === def.primary.name && !f.primary)) {
        log.warn(`Primärfeld heißt "${primary.name}", "${def.primary.name}" existiert aber als normales Feld – bitte manuell prüfen.`);
      } else {
        log.add(`Primärfeld "${primary.name}" → "${def.primary.name}"`);
        if (!DRY) await api("PATCH", `/database/fields/${primary.id}/`, { name: def.primary.name });
      }
    } else if (primary) {
      log.ok(`Primärfeld "${def.primary.name}"`);
    }

    for (const fdef of def.fields) {
      const existing = fields.find((f) => f.name === fdef.name);
      if (existing) {
        if (existing.type !== fdef.type) {
          log.warn(`"${fdef.name}" existiert mit Typ "${existing.type}" (erwartet "${fdef.type}") – nicht verändert.`);
          continue;
        }
        if (fdef.type === "single_select") {
          const have = new Set((existing.select_options || []).map((o) => o.value));
          const missing = fdef.options.filter((o) => !have.has(o.value));
          if (missing.length) {
            log.add(`"${fdef.name}": Optionen ergänzen (${missing.map((m) => m.value).join(", ")})`);
            if (!DRY)
              await api("PATCH", `/database/fields/${existing.id}/`, {
                select_options: [...existing.select_options, ...missing.map((o) => ({ value: o.value, color: o.color }))],
              });
          } else log.ok(`"${fdef.name}"`);
        } else log.ok(`"${fdef.name}"`);
        continue;
      }

      log.add(`Feld "${fdef.name}" (${fdef.type}${fdef.target ? " → " + schema.tables[fdef.target].name : ""})`);
      if (DRY) continue;

      let created;
      const payload = fieldPayload(fdef, tables);
      try {
        created = await api("POST", `/database/fields/table/${tables[key].id}/`, payload);
      } catch (e) {
        if (fdef.type === "link_row" && "link_row_multiple_relationships" in payload && e.status === 400) {
          // Ältere Baserow-Version kennt die Option nicht → ohne erneut versuchen
          delete payload.link_row_multiple_relationships;
          created = await api("POST", `/database/fields/table/${tables[key].id}/`, payload);
        } else if (e.status === 400 && ["number", "date", "created_on", "last_modified"].includes(fdef.type)) {
          // Unbekannte Formatoption in dieser Baserow-Version → mit Standardwerten anlegen
          log.warn(`"${fdef.name}": Formatoptionen abgelehnt, lege mit Standardwerten an.`);
          created = await api("POST", `/database/fields/table/${tables[key].id}/`, {
            name: payload.name,
            type: payload.type,
            ...(fdef.type === "date" ? { date_include_time: true } : {}),
          });
        } else if (fdef.optional) {
          log.warn(`Optionales Feld "${fdef.name}" konnte nicht angelegt werden (${e.status}) – App nutzt stattdessen die Zeilen-ID.`);
          continue;
        } else throw e;
      }

      // Gegenfeld in der Zieltabelle sinnvoll benennen
      if (fdef.type === "link_row" && created.link_row_related_field_id && fdef.related) {
        const targetFields = await loadFields(fdef.target);
        const related = targetFields.find((f) => f.id === created.link_row_related_field_id);
        const wantedName = fdef.related.name;
        if (related && related.name !== wantedName) {
          if (targetFields.some((f) => f.name === wantedName)) {
            log.warn(`Gegenfeld in "${schema.tables[fdef.target].name}" kann nicht "${wantedName}" heißen (Name belegt) – heißt "${related.name}".`);
          } else {
            await api("PATCH", `/database/fields/${related.id}/`, { name: wantedName });
            log.add(`Gegenfeld "${schema.tables[fdef.target].name}.${wantedName}"`);
          }
        }
        await loadFields(fdef.target);
      }
      fields = await loadFields(key);
    }
  }

  // Überflüssige Default-Felder aus manuell erzeugten Tabellen melden (nicht löschen!)
  for (const key of schema.tableOrder) {
    const def = schema.tables[key];
    const known = new Set([def.primary.name, ...def.fields.map((f) => f.name)]);
    for (const other of schema.tableOrder)
      for (const f of schema.tables[other].fields)
        if (f.type === "link_row" && f.target === key && f.related) known.add(f.related.name);
    const extra = fieldCache[key].filter((f) => !known.has(f.name) && !f.primary).map((f) => f.name);
    if (extra.length) log.warn(`"${def.name}" enthält zusätzliche Felder (${extra.join(", ")}) – stören nicht, werden ignoriert.`);
  }
}

async function seedCategories(tables) {
  if (flag("no-seed")) return;
  log.step("Standard-Kategorien");
  if (tables.categories.id < 0) return log.warn("Dry-run – übersprungen.");
  const res = await api("GET", `/database/rows/table/${tables.categories.id}/?user_field_names=true&size=200`);
  const existing = new Set(res.results.map((r) => r[schema.tables.categories.primary.name]).filter(Boolean));
  const fieldName = (k) => schema.tables.categories.fields.find((f) => f.key === k).name;
  const missing = schema.seed.categories.filter((cat) => !existing.has(cat.name));
  if (!missing.length) return log.ok(`Alle ${schema.seed.categories.length} Kategorien vorhanden`);
  if (res.results.length > 0 && missing.length === schema.seed.categories.length) {
    return log.warn("Tabelle enthält bereits eigene Kategorien – Standardliste wird nicht eingefügt.");
  }
  log.add(`${missing.length} Kategorien: ${missing.map((m) => m.name).join(", ")}`);
  if (DRY) return;
  await api("POST", `/database/rows/table/${tables.categories.id}/batch/?user_field_names=true`, {
    items: missing.map((cat) => ({
      [schema.tables.categories.primary.name]: cat.name,
      [fieldName("description")]: cat.description,
      [fieldName("icon")]: cat.icon,
      [fieldName("color")]: cat.color,
    })),
  });
}

async function ensureToken(ws, db) {
  if (flag("no-token")) return null;
  log.step("Datenbank-Token");
  if (DRY || ws.id < 0) return log.warn("Dry-run – kein Token erzeugt."), null;
  const name = `family-account-manager-${new Date().toISOString().slice(0, 10)}`;
  const token = await api("POST", "/database/tokens/", { name, workspace: ws.id });
  // Rechte auf genau diese Datenbank beschränken
  const scope = [["database", db.id]];
  try {
    await api("PATCH", `/database/tokens/${token.id}/`, {
      permissions: { create: scope, read: scope, update: scope, delete: scope },
    });
    log.ok(`Token "${name}" erstellt – Rechte: create/read/update/delete nur auf "${db.name}"`);
  } catch (e) {
    log.warn(`Token erstellt, Rechte konnten nicht eingeschränkt werden (${e.status}). Bitte in Baserow unter Einstellungen → Datenbank-Tokens prüfen.`);
  }
  return token.key;
}

async function writeEnv(file, values) {
  let content = "";
  try {
    await access(file);
    content = await readFile(file, "utf8");
  } catch {
    /* neue Datei */
  }
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null) continue;
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}=.*$`, "m");
    content = re.test(content) ? content.replace(re, line) : content + (content && !content.endsWith("\n") ? "\n" : "") + line + "\n";
  }
  await writeFile(file, content, { mode: 0o600 });
  log.ok(`Werte in ${file} geschrieben`);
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
    ...(tokenKey ? { BASEROW_API_TOKEN: tokenKey } : {}),
  };

  log.step("Fertig");
  console.log("\n  Diese Werte gehören in die .env des Dashboards:\n");
  for (const [k, v] of Object.entries(env)) console.log(`    ${k}=${k === "BASEROW_API_TOKEN" ? c.yellow(v) : v}`);
  if (tokenKey) console.log(c.dim("\n  Der Token wird nur jetzt angezeigt. Behandle ihn wie ein Passwort."));

  const envFile = opt("write-env");
  if (envFile && !DRY) await writeEnv(envFile, env);
  console.log("");
} catch (e) {
  log.err(e.message);
  process.exit(1);
}
