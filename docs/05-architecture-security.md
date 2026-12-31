# 05 – Architecture & security

## Structure

```
┌──────────────── Browser ─────────────────┐
│ React SPA (served by the binary)          │  session cookie only (HttpOnly)
│ Vault crypto: Argon2id + AES-256-GCM      │  master password never leaves the browser
└────────────────────┬─────────────────────┘
                     │ HTTPS (reverse proxy)
┌────────────────────▼─────────────────────────────────────────┐
│ fam – single Go binary, standard library only                 │
│  httpapi   router, security headers, CSRF, auth, body limits  │
│  auth      sessions, login + TOTP, rate limiting / lockout    │
│  setup     setup token, first-run wizard                      │
│  store     in-memory document, atomic encrypted writes        │
│  backup · migrate · audit                                     │
└────────────────────┬─────────────────────────────────────────┘
                     │ AES-256-GCM (keys via HKDF from FAM_SECRET_KEY)
            /data/store.fam · /data/media/<id> · /data/snapshots/
```

## Design decisions

| Decision | Rationale |
|---|---|
| **One binary, no external database** | Family data is small (hundreds to a few thousand records). A single in-memory document with atomic file writes is fast, simple to operate and to back up, and removes Baserow, PostgreSQL and Redis as attack surface |
| **Standard library only** | No third-party Go dependencies → a minimal server-side supply chain, trivial audits with `govulncheck`. The web UI (where the vault crypto runs) does use npm packages: they are locked in `package-lock.json`, installed without install scripts and checked with `npm audit` in CI |
| **Embedded SPA** | The UI is built with Vite and embedded with `go:embed` – one artifact, no Node.js at runtime |
| **Distroless image** | No shell, no package manager; runs as uid 65532 with a read-only root file system |
| **Errors as codes** | The API returns only error codes; the UI translates them (English/German) |
| **IDs kept on migration** | The vault binds each ciphertext to `account:<id>`; keeping v1 row IDs lets the vault open unchanged |

## Encryption at rest

```
FAM_SECRET_KEY (32 bytes)
   ├─ HKDF-SHA256 info "fam/store/v1" ─▶ store key ─▶ AES-256-GCM ─▶ store.fam
   └─ HKDF-SHA256 info "fam/media/v1" ─▶ media key ─▶ AES-256-GCM ─▶ media/<id>
```

- `store.fam` = magic `FAMSTORE` + version + 12-byte random nonce + AES-256-GCM ciphertext of the JSON document; magic and version are authenticated (AAD).
- Every write: copy → serialize → encrypt → `store.fam.tmp` → `fsync` → `rename` → `fsync(dir)`. A crash never leaves a half-written store; on failure the in-memory change is rolled back.
- Images use the same envelope with magic `FAMMEDIA`. The content type is sniffed server-side (PNG, JPEG, WEBP, GIF only, max. 5 MB); client-supplied types are ignored.
- Hourly snapshots (48 kept) are encrypted copies of the store.
- An exclusive file lock prevents two processes from writing the same store.

**What it protects against:** a stolen disk, VM image or backup of `data/` without the key; other users/containers on the host reading the files.
**What it does not:** an attacker who can read `.env` *and* `data/`, or who controls the running process (the key is in memory).

## Vault: client-side end-to-end encryption

Unchanged from v1 – existing vaults keep working.

```
Master password ──Argon2id (64 MiB, 3 iter., 16-byte salt)──▶ KEK ─┐
Recovery key (256 bit) ──HKDF-SHA256──▶ RK ────────────────────────┤ AES-256-GCM, AAD "vault-key"
                                                                   ▼
                                     Vault key VK (256 bit, random)
                                                                   │ AES-256-GCM, AAD "account:<ID>"
                                                                   ▼
                              { password, totp, note } per account → field "secret"
```

- Runs entirely in the browser (Web Crypto + `hash-wasm` for Argon2id). Master password, KEK and VK never leave the browser; VK exists only as a non-extractable `CryptoKey` in the tab. Reload or inactivity (auto-lock) locks the vault.
- The server stores only salt, KDF parameters and the doubly wrapped VK, and validates their format (Argon2 parameters within safe bounds).
- The AAD binds each envelope to its account – ciphertexts cannot be swapped between accounts unnoticed.
- Changing the master password re-wraps only the VK.

## Share links

```
/s/<id>-<token>#<key>
        │        └─ 256-bit key in the URL fragment – never sent to any server
        └─ 256-bit random token – the server stores only SHA-256(token)
```

- The browser encrypts the shared data with a fresh key (optionally mixed with a passphrase via Argon2id) before uploading it.
- Opening is a `POST` that counts a view – link previews in messengers (which use `GET`) do not consume one-time links.
- Expiry is mandatory (max. 30 days), view limit 1–100, rate limit 30 opens per 15 minutes per IP.
- On the last allowed view, on expiry or on revocation the ciphertext is deleted. Deleting an account revokes its active links.

## Authentication & sessions

- **Passwords:** PBKDF2-HMAC-SHA256, 600 000 iterations, 16-byte salt, constant-time comparison, at most 2 hashes computed in parallel; minimum length 12.
- **Two-factor login (optional):** TOTP (RFC 6238, 6 digits, ±1 step) with replay protection, 10 single-use recovery codes (stored as SHA-256). The challenge between password and code is single-use, bound to user and IP, and valid for 5 minutes.
- **Rate limits:** 5 failed attempts per IP and 10 per username within 15 minutes, plus a global progressive delay (max. 5 s) against distributed guessing. Attempts are counted *before* verification, one login per IP at a time. Same limits for the TOTP step and the setup.
- **Sessions:** 32-byte random token in cookie `fam_session` (`HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS); the store keeps only its SHA-256. Idle timeout and absolute lifetime, rotation on login, a password change signs out all other sessions. Active sessions are listed and revocable in the UI.
- **Setup token:** until the first user exists, the setup endpoint requires a random token from `data/setup-token` (constant-time compare, rate-limited). It is deleted after setup.

## Web security

- **CSRF:** every state-changing `/api/*` request needs the header `X-FAM-Request: 1`, and a present `Origin` must match the host or the configured public URL. Together with `SameSite=Strict` cookies this blocks cross-site requests.
- **CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; … frame-ancestors 'none'; base-uri 'none'; object-src 'none'` – no inline scripts at all (`'wasm-unsafe-eval'` is needed for Argon2id in WebAssembly).
- **Headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy` / `-Resource-Policy: same-origin`, restrictive `Permissions-Policy`, `X-Robots-Tag: noindex`, HSTS over HTTPS.
- **Input:** JSON bodies limited to 1 MB (imports 8 MB, uploads 6 MB), unknown fields rejected, every field validated (lengths, http/https URLs, emails, enums, referenced IDs).
- **HTTP server:** header/read/write/idle timeouts, 64 KB header limit, graceful shutdown.
- **CSV export** is protected against formula injection and never contains secrets.

## Audit log

The last 2000 events are kept in the (encrypted) store and shown in *Settings → Audit log*: logins (success, failure, lockout), logout,
password and 2FA changes, revoked sessions, setup, vault initialization/changes, share links (created, opened, revoked),
backups (export/restore), imports and migration, bulk deletion, settings changes. Each entry has time, user and client IP – never secrets.

## What the server can and cannot see

| Data | Server (running process) | Someone with `data/` only | Someone with `data/` + key |
|---|:-:|:-:|:-:|
| Account names, emails, usernames, people, providers, notes | ✓ | ✗ | ✓ |
| Images (avatars, logos) | ✓ | ✗ | ✓ |
| Login password hashes, TOTP secrets | ✓ | ✗ | ✓ |
| Vault contents (passwords, 2FA secrets, secret notes) | ✗ | ✗ | ✗ (only offline guessing against Argon2id) |
| Share link contents | ✗ | ✗ | ✗ (✓ for anyone who also has the link, until the ciphertext is deleted) |
| Vault master password, recovery key | ✗ | ✗ | ✗ |

Notes on this table:

- **"`data/` only" assumes `FAM_SECRET_KEY` is set in the environment.** Without it the server generates
  `data/secret.key`; then a copy of `data/` *is* "`data/` + key" (the UI shows a warning in that case).
- **Snapshots keep history.** `data/snapshots/` holds up to 48 encrypted copies of earlier states, so
  deleted or changed records (and consumed share ciphertexts) remain readable there for anyone with
  `data/` + key until the snapshot is rotated out. Media files are not snapshotted.
- **Sizes leak.** Vault envelopes and share ciphertexts are not padded; the server (and anyone with
  `data/` + key) can see their approximate length, e.g. roughly how long a stored note is.
- **A compromised running server** (code execution in the process) additionally sees login passwords
  and TOTP codes as they are submitted, can mint sessions, and can serve modified JavaScript that
  captures the vault master password at the next unlock – see the threat model below.

## Threat model

| Attacker | Outcome |
|---|---|
| Steals a backup of `data/` or the disk | Sees only ciphertext – nothing without `FAM_SECRET_KEY` (unless the generated `data/secret.key` is in it) |
| Has `data/` **and** the key | Reads metadata; vault contents remain protected by the master password (strong password = practically hopeless) |
| Has your login password but not 2FA | Blocked when TOTP is enabled |
| Has your login (and 2FA) but not the master password | Sees metadata, but no passwords |
| Guesses passwords online | Rate limits, lockout and progressive delay; audit log shows the attempts |
| Gets hold of a share link | Can open it until it expires or is used up – keep expiry short, use one-time links, send the passphrase separately |
| Controls the server **persistently** (root on the Docker host) | Could serve manipulated JavaScript and capture the master password at the next unlock. Every web app with E2E encryption has this risk. Keep the host updated and isolated |
| Compromises a build dependency (npm package, base image) or the published image | Same as above: manipulated code in the image. Pin a version (`FAM_IMAGE`) and update deliberately; dependencies are locked and audited in CI |
| Malware / keylogger on your device | Can read everything – no encryption helps |

The code has not been externally audited. It uses only standard primitives (Go `crypto/*`, Web Crypto AES-GCM/HKDF, Argon2id) and no home-grown cryptography.

## Operational recommendations

- Publish only via HTTPS, ideally behind a VPN or an SSO in front ([04](04-reverse-proxy.md)).
- Enable two-factor login and use a long, unique master password for the vault; store the recovery key offline.
- Keep `FAM_SECRET_KEY` separate from backups of `data/`; test restores now and then.
- Update regularly ([06](06-updating.md)) and review the audit log.
