# 05 – Architecture & security

## Structure

```
┌──────────── Browser ────────────┐
│  React (client components)       │  session cookie only, no token
└───────────────┬──────────────────┘
                │ HTTPS
┌───────────────▼──────────────────────────────────────────────┐
│ Next.js 16 (App Router, Node runtime, standalone)             │
│  proxy.ts           → checks the session before every route   │
│  Server components  → render pages with data                  │
│  Server actions     → CRUD/bulk, each with auth + zod          │
│  /api/search        → global search (command palette)          │
│  /api/media/[name]  → authenticated image proxy                │
│  lib/baserow/       → client · mapper · repository (+cache)    │
└───────────────┬──────────────────────────────────────────────┘
                │ token auth, server-side only
┌───────────────▼──────────────┐
│ Baserow (REST API)            │ → PostgreSQL, Redis, media volume
└──────────────────────────────┘
```

## Design decisions

| Decision | Rationale |
|---|---|
| **Baserow as the single source of truth** | Data is visible and editable in Baserow even without the dashboard (CSV import/export, views, forms). The dashboard keeps no state of its own. |
| **Schema as JSON** (`schema/baserow-schema.json`) | The setup script, mapper and schema check use the same definition. Renaming fields means changing one file. |
| **Setup script via API** | Tables/fields/relations/select options/token created automatically and idempotently. No npm dependencies, also runs inside the container. |
| **Server-side snapshot cache** | Family data is small. All master data tables are loaded together (pages of 200), kept for `CACHE_TTL_SECONDS` and discarded after every write. Search, filters and statistics run in memory, which stays fast even with thousands of accounts. Concurrent requests share one load. |
| **No `cacheComponents`** | Next 16 enables Cache Components by default. For a fully authenticated, dynamic admin app this only adds complexity. Caching happens deliberately in the repository. |
| **Server actions instead of a custom REST API** | Less attack surface and less code. Next.js checks Origin/Host for actions (CSRF protection). Every action additionally checks the session. |
| **Select values as language-neutral keys** | The app works with keys (`active`, `known`, …). The repository maps them to Baserow option IDs and recognises option values in English and German. The UI translates them for display. |
| **Bilingual without an i18n library** | Typed dictionaries (`src/lib/i18n`); TypeScript enforces complete translations. Language via cookie → `APP_LOCALE` → browser language. Baserow table and field names in English or German (`BASEROW_SCHEMA_LANG`). |
| **Simple link fields** | "Person", "Provider" and "Category" are links in Baserow. The app treats them as 1:1 (first link) and disables multiple links during setup if the Baserow version supports it. |
| **Archive instead of delete** | Boolean field "Archived". Archived accounts are excluded from statistics and lists but are kept. Deleting is still possible (Baserow trash, 72 h). |
| **Completeness as rules** | `lib/domain/completeness.ts`, pure functions. Individual checks can be disabled via `COMPLETENESS_IGNORE` (e.g. "recovery"). The login URL also counts as present if the provider has one. |
| **UI: shadcn/ui patterns on Radix** | The components live in the project (`components/ui`), no runtime dependency on a registry download. Native `<select>` in forms → robust, accessible, easy to use on mobile. |
| **Forms without auto-reset** | React 19 resets `<form action>` after submission. On validation errors all input would be lost. Forms are therefore submitted via `onSubmit` + `startTransition`. |

## Security concept

**Authentication**
- A single admin login (`ADMIN_USERNAME` + scrypt hash, N=32768). The hash is created with `scripts/hash-password.mjs`; no plaintext in `.env`.
- Rate limit: 5 failed attempts per IP within 15 minutes. The IP is read from the right of `X-Forwarded-For` (`TRUST_PROXY_HOPS`) so clients cannot spoof it.
  On top of that, a global, increasing delay applies after many failed attempts (against IP rotation). Username and password are compared in constant time.
- Sessions are additionally tracked server-side (in memory). Logging out revokes immediately; a container restart logs everyone out.
- Session: HS256 JWT (`jose`) in an `httpOnly`, `SameSite=Lax` cookie, `Secure` automatically over HTTPS, lifetime `SESSION_MAX_AGE_HOURS`.
- A fingerprint of the password hash is embedded in the token. If the password changes, all sessions become invalid.
- `next` parameter after login: relative paths only (no open redirect).

**Authorization (defense in depth)**
1. `src/proxy.ts`: without a valid session, only `/login`, `/api/health` and the share pages `/s/*` and `/api/share/open`. The API responds with 401, pages redirect to the login.
2. Layout/pages: `requireSession()`
3. Every server action: `guarded()` → `assertSession()`
4. Route handlers (`/api/search`, `/api/media`): their own session check

**Data & secrets**
- `BASEROW_API_TOKEN` exists only in the server process (no `NEXT_PUBLIC_` variable, `server-only` imports). The browser never communicates with Baserow directly.
- The database token is restricted to exactly one database.
- Passwords are stored in Baserow **only end-to-end encrypted** (see crypto design below).
- Input is validated with zod (lengths, email, URLs http/https only, select values against the schema, limited ID lists). Uploads: image types only, max. 5 MB.
- Image proxy: file name checked by regex, `image/*` only, its own CSP + `sandbox`, `nosniff`.
- Logs: only method, path (contains IDs only), status and Baserow error code. No row contents, no tokens.

**HTTP headers**: Content Security Policy with a **per-request nonce** (`src/proxy.ts`): only scripts carrying this nonce run (`'strict-dynamic'`), injected inline scripts are blocked; `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`. In addition (`next.config.ts`): `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS, restrictive `Permissions-Policy`, `X-Robots-Tag: noindex`, no `X-Powered-By`.

**Public paths** (`/s/*`, `/api/share/open`): the proxy only allows GET there, or exactly POST to the share endpoint, and blocks server actions – otherwise the login action, for example, would be reachable via `/s/…`, bypassing an SSO in front.

**Container**: non-root user (uid 1001), `read_only` root FS, `cap_drop: ALL`, `no-new-privileges`, health check, log rotation. Ports bound to `127.0.0.1` by default.

**Operational recommendations**
- Publish only via HTTPS and ideally behind a VPN or an SSO in front (e.g. Pangolin auth, Authentik).
- Disable Baserow signups after creating the admin. Enable 2FA for Baserow itself if available.
- Encrypt backups (see [03](03-backup-maintenance.md)).

## Vault: crypto design (since 1.1)

```
Master password ──Argon2id (64 MiB, 3 iter., 16-byte salt)──▶ KEK ─┐
Recovery key (256 bit) ──HKDF-SHA256──▶ RK ────────────────────────┤ AES-256-GCM, AAD "vault-key"
                                                                   ▼
                                     Vault key VK (256 bit, random)
                                                                   │ AES-256-GCM, AAD "account:<row ID>"
                                                                   ▼
                              { password, totp, note } per account → Baserow field "Vault (encrypted)"
```

- Everything runs in the browser (WebCrypto + `hash-wasm` for Argon2id). The master password, KEK and VK never leave the browser.
  The VK only exists as a non-extractable `CryptoKey` in the tab's memory. Reloading or inactivity (auto-lock) locks the vault.
- Baserow (table "System", row `vault`) only stores the salt, KDF parameters and the doubly wrapped VK.
- The AAD binds every envelope to its account row: a ciphertext cannot be silently swapped into another account.
- Changing the master password only re-wraps the VK; the data itself is not re-encrypted.

**Share links:** each share link gets its own 256-bit key. It is placed in the URL fragment (`#…`), which browsers
**never** send to servers. Optionally, a passphrase is mixed in via Argon2id (HKDF). Only the ciphertext is stored.
Opening via POST counts the view (link previews in messengers do not consume one-time links). On the last allowed view,
on expiry or on revocation, the ciphertext is deleted. A wrong passphrase does not cost another view; the second attempt runs locally.

**Honest limits (threat model):**

| Attacker | Outcome |
|---|---|
| has a Baserow backup, the API token or the database | sees only ciphertext and can guess offline against Argon2id. Strong master password = practically hopeless |
| has your dashboard login but not the master password | sees metadata (accounts, email addresses) but no passwords |
| controls the server **persistently** (root on the Docker host) | could serve manipulated JavaScript and capture the master password at the next unlock. Every web app with E2E encryption has this risk (Bitwarden Web included). Keep the server up to date and isolated |
| malware/keylogger on your PC | can read everything; no encryption helps here either |
| has a share link | can open it until it expires or is used up. Keep expiry short, use one-time links, send the passphrase separately |

The code has not been externally audited. It uses only standard primitives (WebCrypto AES-GCM/HKDF, Argon2id), no home-grown crypto.

## Ideas for extensions

- Multiple dashboard users or OIDC login (Authentik)
- Reminders (e.g. "password needs reset" for > 30 days)
- Export as an encrypted PDF ("emergency binder")
