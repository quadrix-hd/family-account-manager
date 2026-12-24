#!/usr/bin/env node
/**
 * Generates a password hash for ADMIN_PASSWORD_HASH and a random SESSION_SECRET.
 *
 *   node scripts/hash-password.mjs                 # asks interactively
 *   docker compose run --rm dashboard node scripts/hash-password.mjs
 *
 * Format: scrypt:N:r:p:salt:hash (base64url). Deliberately without "$", so there are no
 * escaping issues in .env files and docker-compose (unlike bcrypt hashes).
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
    console.error("No TTY. Use: echo -n 'password' | node scripts/hash-password.mjs --stdin");
    process.exit(1);
  }
  pw = await askHidden("New dashboard password: ");
  const pw2 = await askHidden("Repeat: ");
  if (pw !== pw2) {
    console.error("Passwords do not match.");
    process.exit(1);
  }
}
if (pw.length < 12) {
  console.error("Please use at least 12 characters.");
  process.exit(1);
}
const N = 32768, r = 8, p = 1;
const salt = randomBytes(16);
const hash = scryptSync(pw, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
console.log("\nAdd to your .env:\n");
console.log(`ADMIN_PASSWORD_HASH=scrypt:${N}:${r}:${p}:${salt.toString("base64url")}:${hash.toString("base64url")}`);
console.log(`SESSION_SECRET=${randomBytes(48).toString("base64url")}`);
console.log("");
