#!/usr/bin/env node
/**
 * Erzeugt einen Passwort-Hash für ADMIN_PASSWORD_HASH und ein zufälliges SESSION_SECRET.
 *
 *   node scripts/hash-password.mjs                 # fragt interaktiv
 *   docker compose run --rm dashboard node scripts/hash-password.mjs
 *
 * Format: scrypt:N:r:p:salt:hash (base64url). Bewusst ohne "$", damit es in .env-Dateien
 * und docker-compose keine Escaping-Probleme gibt (anders als bei bcrypt-Hashes).
 */
import { scryptSync, randomBytes } from "node:crypto";
import readline from "node:readline/promises";

async function askHidden(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => s.includes(q) && rl.output.write(s);
  const a = await rl.question(q);
  rl.close();
  process.stdout.write("\n");
  return a;
}

let pw = process.argv[2] === "--stdin" ? (await new Promise((r) => {
  let d = ""; process.stdin.on("data", (c) => (d += c)); process.stdin.on("end", () => r(d.trim()));
})) : "";
if (!pw) {
  if (!process.stdin.isTTY) {
    console.error("Kein TTY. Nutze: echo -n 'passwort' | node scripts/hash-password.mjs --stdin");
    process.exit(1);
  }
  pw = await askHidden("Neues Dashboard-Passwort: ");
  const pw2 = await askHidden("Wiederholen: ");
  if (pw !== pw2) {
    console.error("Passwörter stimmen nicht überein.");
    process.exit(1);
  }
}
if (pw.length < 12) {
  console.error("Bitte mindestens 12 Zeichen verwenden.");
  process.exit(1);
}
const N = 32768, r = 8, p = 1;
const salt = randomBytes(16);
const hash = scryptSync(pw, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
console.log("\nIn die .env eintragen:\n");
console.log(`ADMIN_PASSWORD_HASH=scrypt:${N}:${r}:${p}:${salt.toString("base64url")}:${hash.toString("base64url")}`);
console.log(`SESSION_SECRET=${randomBytes(48).toString("base64url")}`);
console.log("");
