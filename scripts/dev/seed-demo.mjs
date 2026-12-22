#!/usr/bin/env node
/**
 * NUR FÜR TESTS: füllt eine (Mock-)Baserow-Instanz mit Beispieldaten über den Datenbank-Token.
 * Liest BASEROW_URL, BASEROW_API_TOKEN und die Table-IDs aus der Umgebung.
 *   node --env-file=.env scripts/dev/seed-demo.mjs
 */
const U = process.env.BASEROW_URL, T = process.env.BASEROW_API_TOKEN;
const id = (k) => Number(process.env[`BASEROW_${k}_TABLE_ID`]);
const api = async (m, p, b) => {
  const r = await fetch(`${U}/api${p}`, { method: m, headers: { Authorization: `Token ${T}`, "Content-Type": "application/json" }, body: b && JSON.stringify(b) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const rows = async (t) => (await api("GET", `/database/rows/table/${t}/?user_field_names=true&size=200`)).results;
const batch = async (t, items) => (await api("POST", `/database/rows/table/${t}/batch/?user_field_names=true`, { items })).items;

const cats = Object.fromEntries((await rows(id("CATEGORIES"))).map((c) => [c.Name, c.id]));
const persons = await batch(id("PERSONS"), [
  { Name: "Mama", Beziehung: "Mutter", "E-Mail-Adressen": "mama@example.de\nmama.alt@web.de", Telefonnummer: "+49 171 1234567" },
  { Name: "Papa", Beziehung: "Vater", "E-Mail-Adressen": "papa@example.de", Telefonnummer: "+49 160 7654321" },
  { Name: "Oma Hilde", Beziehung: "Großmutter", "E-Mail-Adressen": "", Notizen: "Hat kein Smartphone, nur Festnetz." },
  { Name: "Basti", Beziehung: "Ich", "E-Mail-Adressen": "basti@example.de" },
]);
const P = Object.fromEntries(persons.map((p) => [p.Name, p.id]));
const provs = await batch(id("PROVIDERS"), [
  { Name: "Amazon", Website: "https://amazon.de", "Login-URL": "https://www.amazon.de/ap/signin", Kategorie: [cats.Shopping] },
  { Name: "Netflix", Website: "https://netflix.com", "Login-URL": "https://www.netflix.com/login", Kategorie: [cats.Streaming] },
  { Name: "Sparkasse", Website: "https://sparkasse.de", Kategorie: [cats.Banken], Beschreibung: "Online-Banking" },
  { Name: "Telekom", Website: "https://telekom.de", "Login-URL": "https://www.telekom.de/kundencenter", Kategorie: [cats.Mobilfunk] },
  { Name: "GMX", Website: "https://gmx.net", "Login-URL": "https://www.gmx.net", Kategorie: [cats["E-Mail"]] },
  { Name: "ELSTER", Website: "https://elster.de", "Login-URL": "https://www.elster.de/eportal/login", Kategorie: [cats["Behörden"]] },
  { Name: "AOK", Website: "https://aok.de", Kategorie: [cats.Versicherungen] },
  { Name: "Spotify", Website: "https://spotify.com", "Login-URL": "https://accounts.spotify.com/login", Kategorie: [cats.Streaming] },
]);
const V = Object.fromEntries(provs.map((p) => [p.Name, p]));
const acc = (name, prov, person, extra = {}) => ({
  "Account-Name": name, Anbieter: [V[prov].id], Person: person ? [P[person]] : [], Kategorie: V[prov].Kategorie.map((k) => k.id),
  Accountstatus: "Aktiv", ...extra,
});
await batch(id("ACCOUNTS"), [
  acc("Amazon – Mama", "Amazon", "Mama", { "Login-E-Mail": "mama@example.de", Benutzername: "mama@example.de", Passwortstatus: "Im Passwortmanager gespeichert", "2FA-Status": "Aktiv", "Recovery-Methode": "SMS an +49 171 1234567", "Passwortmanager-Verweis": "Vaultwarden › Familie › Amazon Mama" }),
  acc("Amazon – Papa", "Amazon", "Papa", { "Login-E-Mail": "papa@example.de", Passwortstatus: "Unbekannt", "2FA-Status": "Inaktiv" }),
  acc("Netflix Familie", "Netflix", "Papa", { "Login-E-Mail": "papa@example.de", Benutzername: "papa", Passwortstatus: "Bekannt", "2FA-Status": "Unbekannt", "Recovery-Methode": "E-Mail", "Kunden-/Vertragsnummer": "NF-88213" }),
  acc("Online-Banking", "Sparkasse", "Mama", { Benutzername: "Legitimations-ID 4711", Passwortstatus: "Im Passwortmanager gespeichert", "2FA-Status": "Aktiv", "Kunden-/Vertragsnummer": "DE12 3456 …", "Login-URL": "https://www.sparkasse-zollernalb.de" }),
  acc("Telekom Kundencenter", "Telekom", "Oma Hilde", { "Kunden-/Vertragsnummer": "550 123 456", Passwortstatus: "Muss zurückgesetzt werden", Accountstatus: "Wird überprüft", Notizen: "Festnetz + DSL 16" }),
  acc("GMX Postfach", "GMX", "Mama", { "Login-E-Mail": "mama.alt@web.de", Benutzername: "mama.alt", Passwortstatus: "Unbekannt", Accountstatus: "Inaktiv" }),
  acc("ELSTER Steuer", "ELSTER", "Papa", { Benutzername: "papa-elster", Passwortstatus: "Bekannt", "Recovery-Methode": "Zertifikatsdatei im Tresor, Backup auf NAS", "2FA-Status": "Aktiv", "Login-E-Mail": "papa@example.de" }),
  acc("AOK Online", "AOK", null, { "Kunden-/Vertragsnummer": "A123456789" }),
  acc("Spotify Duo", "Spotify", "Basti", { "Login-E-Mail": "basti@example.de", Benutzername: "hipps", Passwortstatus: "Im Passwortmanager gespeichert", "2FA-Status": "Aktiv", "Recovery-Methode": "E-Mail" }),
  acc("Amazon – Oma", "Amazon", "Oma Hilde", { Accountstatus: "Unbekannt" }),
]);
console.log("Demo-Daten angelegt.");
