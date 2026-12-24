#!/usr/bin/env node
/**
 * TESTING ONLY: fills a (mock) Baserow instance with sample data via the database token.
 * Reads BASEROW_URL, BASEROW_API_TOKEN, the table IDs and BASEROW_SCHEMA_LANG (de|en) from the environment.
 *   node --env-file=.env scripts/dev/seed-demo.mjs
 * Field names and select option values are taken from schema/baserow-schema.json in the schema language.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const schema = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "schema", "baserow-schema.json"), "utf8"));
const LANG = process.env.BASEROW_SCHEMA_LANG?.trim().toLowerCase() === "en" ? "en" : "de";
const nm = (x) => (LANG === "en" ? x.name_en ?? x.name : x.name);
/** Baserow field name for table/key in the schema language. */
const fld = (table, key) => {
  const t = schema.tables[table];
  if (t.primary.key === key) return nm(t.primary);
  const f = t.fields.find((x) => x.key === key);
  if (!f) throw new Error(`Unknown field ${table}.${key}`);
  return nm(f);
};
/** Select option value for an option key in the schema language. */
const opt = (key, optKey) => {
  const o = schema.tables.accounts.fields.find((f) => f.key === key).options.find((x) => x.key === optKey);
  return LANG === "en" ? o.value_en ?? o.value : o.value;
};
/** Builds a row object from { key: value } using the schema field names. */
const row = (table, obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [fld(table, k), v]));

const U = process.env.BASEROW_URL, T = process.env.BASEROW_API_TOKEN;
const id = (k) => Number(process.env[`BASEROW_${k}_TABLE_ID`]);
const api = async (m, p, b) => {
  const r = await fetch(`${U}/api${p}`, { method: m, headers: { Authorization: `Token ${T}`, "Content-Type": "application/json" }, body: b && JSON.stringify(b) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const rows = async (t) => (await api("GET", `/database/rows/table/${t}/?user_field_names=true&size=200`)).results;
const batch = async (t, items) => (await api("POST", `/database/rows/table/${t}/batch/?user_field_names=true`, { items })).items;

// Categories by German seed name, matched against German or English names in Baserow
const catRows = await rows(id("CATEGORIES"));
const catByName = new Map(catRows.map((c) => [String(c[fld("categories", "name")] || "").toLowerCase(), c.id]));
const cat = (de) => {
  const seed = schema.seed.categories.find((c) => c.name === de);
  const hit = [de, seed?.name_en].filter(Boolean).map((n) => catByName.get(n.toLowerCase())).find((x) => x !== undefined);
  return hit !== undefined ? [hit] : [];
};

// Demo content per language (German content is the original; English is for international demos/screenshots)
const DEMO = LANG === "en" ? {
  persons: [
    { name: "Mom", relation: "Mother", emails: "mom@example.com\nmom.old@example.net", phone: "+44 7700 900123" },
    { name: "Dad", relation: "Father", emails: "dad@example.com", phone: "+44 7700 900456" },
    { name: "Grandma Rose", relation: "Grandmother", emails: "", notes: "No smartphone, landline only." },
    { name: "Alex", relation: "Me", emails: "alex@example.com" },
  ],
  providers: [
    { name: "Amazon", website: "https://amazon.com", loginUrl: "https://www.amazon.com/ap/signin", category: cat("Shopping") },
    { name: "Netflix", website: "https://netflix.com", loginUrl: "https://www.netflix.com/login", category: cat("Streaming") },
    { name: "PayPal", website: "https://paypal.com", loginUrl: "https://www.paypal.com/signin", category: cat("Banken"), description: "Online payments" },
    { name: "Vodafone", website: "https://vodafone.com", category: cat("Mobilfunk") },
    { name: "Google / Gmail", website: "https://google.com", loginUrl: "https://accounts.google.com", category: cat("E-Mail") },
    { name: "Steam", website: "https://steampowered.com", loginUrl: "https://store.steampowered.com/login", category: cat("Gaming") },
    { name: "Dropbox", website: "https://dropbox.com", category: cat("Sonstiges") },
    { name: "Spotify", website: "https://spotify.com", loginUrl: "https://accounts.spotify.com/login", category: cat("Streaming") },
  ],
  accounts: [
    ["Amazon – Mom", "Amazon", "Mom", { loginEmail: "mom@example.com", username: "mom@example.com", passwordStatus: "manager", twoFactorStatus: "active", recovery: "SMS to +44 7700 900123", passwordManagerRef: "Vaultwarden › Family › Amazon Mom" }],
    ["Amazon – Dad", "Amazon", "Dad", { loginEmail: "dad@example.com", passwordStatus: "unknown", twoFactorStatus: "inactive" }],
    ["Netflix Family", "Netflix", "Dad", { loginEmail: "dad@example.com", username: "dad", passwordStatus: "known", twoFactorStatus: "unknown", recovery: "Email", customerNumber: "NF-88213" }],
    ["PayPal", "PayPal", "Mom", { loginEmail: "mom@example.com", passwordStatus: "manager", twoFactorStatus: "active", recovery: "Backup codes in the safe" }],
    ["Vodafone contract", "Vodafone", "Grandma Rose", { customerNumber: "550 123 456", passwordStatus: "reset", accountStatus: "review", notes: "Landline + broadband" }],
    ["Old Gmail", "Google / Gmail", "Mom", { loginEmail: "mom.old@example.net", username: "mom.old", passwordStatus: "unknown", accountStatus: "inactive" }],
    ["Steam", "Steam", "Alex", { username: "alex_plays", passwordStatus: "known", recovery: "Steam Guard mobile app", twoFactorStatus: "active", loginEmail: "alex@example.com" }],
    ["Dropbox family", "Dropbox", null, { customerNumber: "DB-2048" }],
    ["Spotify Duo", "Spotify", "Alex", { loginEmail: "alex@example.com", username: "alex", passwordStatus: "manager", twoFactorStatus: "active", recovery: "Email" }],
    ["Amazon – Grandma", "Amazon", "Grandma Rose", { accountStatus: "unknown" }],
  ],
} : {
  persons: [
    { name: "Mama", relation: "Mutter", emails: "mama@example.de\nmama.alt@web.de", phone: "+49 171 1234567" },
    { name: "Papa", relation: "Vater", emails: "papa@example.de", phone: "+49 160 7654321" },
    { name: "Oma Hilde", relation: "Großmutter", emails: "", notes: "Hat kein Smartphone, nur Festnetz." },
    { name: "Basti", relation: "Ich", emails: "basti@example.de" },
  ],
  providers: [
    { name: "Amazon", website: "https://amazon.de", loginUrl: "https://www.amazon.de/ap/signin", category: cat("Shopping") },
    { name: "Netflix", website: "https://netflix.com", loginUrl: "https://www.netflix.com/login", category: cat("Streaming") },
    { name: "Sparkasse", website: "https://sparkasse.de", category: cat("Banken"), description: "Online-Banking" },
    { name: "Telekom", website: "https://telekom.de", loginUrl: "https://www.telekom.de/kundencenter", category: cat("Mobilfunk") },
    { name: "GMX", website: "https://gmx.net", loginUrl: "https://www.gmx.net", category: cat("E-Mail") },
    { name: "ELSTER", website: "https://elster.de", loginUrl: "https://www.elster.de/eportal/login", category: cat("Behörden") },
    { name: "AOK", website: "https://aok.de", category: cat("Versicherungen") },
    { name: "Spotify", website: "https://spotify.com", loginUrl: "https://accounts.spotify.com/login", category: cat("Streaming") },
  ],
  accounts: [
    ["Amazon – Mama", "Amazon", "Mama", { loginEmail: "mama@example.de", username: "mama@example.de", passwordStatus: "manager", twoFactorStatus: "active", recovery: "SMS an +49 171 1234567", passwordManagerRef: "Vaultwarden › Familie › Amazon Mama" }],
    ["Amazon – Papa", "Amazon", "Papa", { loginEmail: "papa@example.de", passwordStatus: "unknown", twoFactorStatus: "inactive" }],
    ["Netflix Familie", "Netflix", "Papa", { loginEmail: "papa@example.de", username: "papa", passwordStatus: "known", twoFactorStatus: "unknown", recovery: "E-Mail", customerNumber: "NF-88213" }],
    ["Online-Banking", "Sparkasse", "Mama", { username: "Legitimations-ID 4711", passwordStatus: "manager", twoFactorStatus: "active", customerNumber: "DE12 3456 …", loginUrl: "https://www.sparkasse-zollernalb.de" }],
    ["Telekom Kundencenter", "Telekom", "Oma Hilde", { customerNumber: "550 123 456", passwordStatus: "reset", accountStatus: "review", notes: "Festnetz + DSL 16" }],
    ["GMX Postfach", "GMX", "Mama", { loginEmail: "mama.alt@web.de", username: "mama.alt", passwordStatus: "unknown", accountStatus: "inactive" }],
    ["ELSTER Steuer", "ELSTER", "Papa", { username: "papa-elster", passwordStatus: "known", recovery: "Zertifikatsdatei im Tresor, Backup auf NAS", twoFactorStatus: "active", loginEmail: "papa@example.de" }],
    ["AOK Online", "AOK", null, { customerNumber: "A123456789" }],
    ["Spotify Duo", "Spotify", "Basti", { loginEmail: "basti@example.de", username: "hipps", passwordStatus: "manager", twoFactorStatus: "active", recovery: "E-Mail" }],
    ["Amazon – Oma", "Amazon", "Oma Hilde", { accountStatus: "unknown" }],
  ],
};

const persons = await batch(id("PERSONS"), DEMO.persons.map((p) => row("persons", p)));
const P = Object.fromEntries(persons.map((p) => [p[fld("persons", "name")], p.id]));
const provs = await batch(id("PROVIDERS"), DEMO.providers.map((p) => row("providers", p)));
const V = Object.fromEntries(provs.map((p) => [p[fld("providers", "name")], p]));
// Option values are given as language-neutral keys and translated to the schema language.
const OPT_KEYS = ["passwordStatus", "twoFactorStatus", "accountStatus"];
const acc = (name, prov, person, extra = {}) => {
  const o = {
    name, provider: [V[prov].id], person: person ? [P[person]] : [], category: V[prov][fld("providers", "category")].map((k) => k.id),
    accountStatus: "active", ...extra,
  };
  for (const k of OPT_KEYS) if (o[k]) o[k] = opt(k, o[k]);
  return row("accounts", o);
};
await batch(id("ACCOUNTS"), DEMO.accounts.map(([n, pv, pe, x]) => acc(n, pv, pe, x)));
console.log(`Demo data created (schema language: ${LANG}).`);
