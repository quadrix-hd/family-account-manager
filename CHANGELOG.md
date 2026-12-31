# Changelog

## 2.0.0

A complete rewrite: Family Account Manager is now **one Go binary in one container**, with the web UI embedded and all data
encrypted in a single store file. Baserow is no longer needed. v1 (Next.js + Baserow) lives on in the
[`v1` branch](https://github.com/quadrix-hd/family-account-manager/tree/v1).

**New**
- **Single container:** Go server (standard library only) with the React SPA embedded via `go:embed`. Distroless image (~20 MB), runs as uid 65532 with a read-only root file system. Images for amd64 and arm64.
- **Encryption at rest:** all data – accounts, people, providers, categories, settings, users, sessions, share links, audit log – in `data/store.fam`, encrypted with AES-256-GCM. Images are encrypted too. Keys derived via HKDF-SHA256 from `FAM_SECRET_KEY`. Atomic writes and hourly snapshots (48 kept).
- **One-command installer:** `curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh` – checks/installs Docker, generates the key, creates the data directory, starts the container and prints the setup link. Running it again updates the installation. Non-interactive mode via `FAM_*` variables.
- **Setup wizard in the browser** protected by a one-time setup token (`data/setup-token`): admin account, app name, public URL, language, default categories – or migration from v1.
- **Two-factor login (TOTP)** with 10 recovery codes and replay protection.
- **Session management:** list and revoke active sessions, sign out everywhere else; password changes revoke other sessions.
- **Audit log** of security-relevant events (logins, lockouts, 2FA, share links, backups, imports, settings).
- **Encrypted backups in the UI:** passphrase-protected `.fambak` export/restore (PBKDF2-SHA256 + AES-256-GCM), independent of the server key.
- **Migration from v1** in the setup wizard or settings: reads all data from the Baserow REST API, keeps row IDs (the vault opens with the same master password), downloads avatars and logos.
- **Settings in the UI** instead of `.env`: app name, public URL, default language, completeness rules, vault auto-lock.
- **CLI:** `fam reset-password`, `fam disable-totp`, `fam gen-key`, `fam healthcheck`.
- `Makefile` for development (`make run`, `make test`, `make lint`, `make docker`).

**Security**
- Login passwords hashed with PBKDF2-SHA256 (600 000 iterations); rate limits per IP and per username, progressive global delay.
- Session tokens stored only as SHA-256; cookies `HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS.
- CSRF protection with a custom request header and origin check on all state-changing API calls.
- Strict CSP without any inline scripts; full set of security headers.
- Share link tokens stored only as hashes.
- Strict input validation (unknown JSON fields rejected, body size limits), content sniffing for uploads.
- Container: distroless, non-root, `cap_drop: ALL`, `no-new-privileges`, read-only, port bound to `127.0.0.1`.
- Re-authentication with the sign-in password for sensitive actions (backup export/restore, changing the vault keys); restoring users additionally needs a 2FA code. A stolen session cookie alone can't take over the account.
- Vault metadata updates use compare-and-swap, so a stale browser tab can't overwrite newer vault keys.
- IPv6 clients are rate-limited per /64; lockouts survive key floods; password re-checks count toward the per-username lockout.
- Expired, used-up and revoked share ciphertexts are deleted every 15 minutes; outdated password hashes are upgraded on login.
- Backup restore validates the whole document (IDs, users, hashes, media) and keeps the current audit log and share state.
- Migration from v1 is bounded (page/row/byte/image limits), fetches images only from the Baserow host and refuses link-local/metadata addresses.
- The setup token travels in the URL fragment (`/setup#token=…`), so it never shows up in proxy logs.
- Reviewed by three independent security reviews before release (HTTP/auth, crypto/storage, frontend/container/supply chain).
- CI: `go vet`, `go test -race`, `staticcheck`, `govulncheck`, `npm audit`, `shellcheck`, container smoke test.

**Breaking changes**
- **Baserow is no longer used.** Data is migrated once into the new store ([migration guide](docs/07-migration-from-v1.md)).
- **New configuration:** all v1 variables (`BASEROW_*`, `ADMIN_*`, `SESSION_SECRET`, `PUBLIC_URL`, `APP_*`, `DASHBOARD_*`, …) are gone. v2 uses `FAM_SECRET_KEY`, `FAM_BIND`, `FAM_PORT`, `FAM_TRUST_PROXY_HOPS`, `FAM_COOKIE_SECURE`, `FAM_SESSION_*`, `FAM_LOG_LEVEL`, `FAM_IMAGE`, `TZ` ([configuration](docs/02-configuration.md)).
- **New installation:** Compose service `fam` (project `fam`), data in `./data` (owned by uid 65532), new `docker-compose.yml`. Install v2 next to v1, not over it.
- **`:latest` now points to v2.** v1 installations should update to 1.3.2 first (its compose file pins `:1.3`), or set `DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3`.
- Public paths for SSO bypass changed: `/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config` ([reverse proxy](docs/04-reverse-proxy.md)).
- Active share links are not migrated – create new ones.
- The version is now read from the `VERSION` file.

**Docs**
- New guides for v2 in English and German: installation, configuration, backup & restore, reverse proxy, architecture & security, updating, migration from v1.
- The v1 guides (Baserow setup, Baserow backup scripts, network setup) were removed from `main`; they remain available in the `v1` branch.

**Migration path:** update v1 to 1.3.2 (pins the v1 image to `:1.3`) → install v2 next to it → choose "Migrate from v1" in the setup wizard → check, switch the reverse proxy → shut down v1 and Baserow.

## 1.3.2

**Changed**
- The v1 Docker image is pinned to the 1.3 line (`:1.3`) and v1 releases no longer publish `:latest`, so `docker compose pull`
  on a v1 installation never jumps to v2 by accident.

## 1.3.1

**New**
- **Prebuilt Docker images** on GitHub Container Registry (`ghcr.io/quadrix-hd/family-account-manager`, amd64 + arm64),
  published automatically on every release. Installing and updating is now `docker compose pull && docker compose up -d` – no local build.
- `DASHBOARD_IMAGE` in `.env` pins a specific version (e.g. `:1.3.1`). Building locally is still possible with `docker-compose.build.yml`.

## 1.3.0

**New**
- **Bilingual UI (English/German)** with a language switcher in the sidebar, the settings and on the login page.
  The language is chosen by cookie → `APP_LOCALE` (default for an installation) → browser language → English.
- **English Baserow schema:** new installations can create English table and field names with
  `setup-baserow.mjs --lang en`. The script prints `BASEROW_SCHEMA_LANG` together with the table IDs. Existing (German) installations keep `de`.
- **Language-neutral select options:** password status, 2FA status and account status are handled as keys internally; option values are recognised in both languages.
- `seed-providers.mjs` matches categories in English or German.
- **English documentation**; the German guides are now in [docs/de](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/de/01-installation.md), the German README in [README.de.md](https://github.com/quadrix-hd/family-account-manager/blob/v1/README.de.md).
- [CONTRIBUTING.md](https://github.com/quadrix-hd/family-account-manager/blob/v1/CONTRIBUTING.md) with development setup, translation guide and PR checklist.

**CI**
- Route type generation (typegen) runs before the type check
- Updated GitHub Actions
- Dependabot updates are grouped

**Update from 1.2:** no schema changes, see [docs/06-updating.md](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/06-updating.md#12--13)

## 1.2.0

**Security (review by three reviewers)**
- Server actions (e.g. login) were reachable via the public paths `/s/*` – bypassing an SSO in front. The proxy now blocks everything there except GET and the share endpoint
- The login lockout could be bypassed with parallel requests (17 of 40 got through). Now: a failed attempt is counted before verification, one request per IP at a time, max. 2 password hashes in parallel
- Open redirect after login (`?next=/%09/evil.com`) closed
- Content Security Policy with a per-request nonce: injected inline scripts no longer run
- Vault parameters (Argon2) limited server-side, IDs validated in all actions
- Deleting an account revokes its active share links; duplicates no longer inherit the "Stored in vault" status

**Fixed**
- Import: partial failures created duplicates on retry; local addresses (IP/port, `.local`) were merged incorrectly; skipped rows can be imported manually; large files are paginated
- Completeness: "login" now counts email **or** username; the password counts as present if it is in the vault; the login URL falls back to the provider's (`COMPLETENESS_IGNORE`: `email`/`username` are treated as `login` automatically)
- Form: errors while saving credentials stay visible, saving again no longer creates a second account; an invalid 2FA secret blocks saving
- Share dialog, vault status on connection errors, account names as real links, checkboxes visible on touch devices

**Backup/restore**
- `backup.sh`/`restore.sh` locate the data directory via the container (volume name does not matter), additionally back up the Compose file and refuse unencrypted backups without `ALLOW_PLAINTEXT=1`
- Restore asks when the `SECRET_KEY` differs and no longer aborts on harmless `pg_restore` warnings
- The scripts belong in the Baserow directory (e.g. `/opt/baserow`), see [docs/03](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/03-backup-maintenance.md)

**Other**
- `seed-providers.mjs` is included in the image
- Docs: port exposure/firewall, Caddy exceptions for share links, upload limit for nginx, server migration revised

## 1.1.1

**Fixed (review)**
- Redirect loop between `/login` and `/` after a container restart with a still-valid cookie
- Avatar and logo uploads over 1 MB failed (server action limit is now 6 MB)
- If the vault locked while typing, new credentials were lost on save without warning. Now the unlock dialog appears first
- Clicking "Unlock" right after the page loaded had no effect
- If credentials belonged to a different vault, the editor hung. Now a message is shown and the data can be overwritten
- Public page was misaligned on narrow phones

**Hardening**
- Content Security Policy with `connect-src 'self'` (makes exfiltrating data to third-party servers harder)
- HSTS header
- Rate limit also when opening the public share page
- Setup script: fallback if a Baserow version does not know certain field options

## 1.1.0

**New**
- **Vault with end-to-end encryption:** password, 2FA secret (with live code) and secret note per account.
  Encryption happens in the browser (Argon2id + AES-256-GCM). The server, Baserow and backups only see ciphertext.
  Includes a recovery key, auto-lock and a password generator.
- **Share links:** share credentials via link, end-to-end encrypted (the key is in the `#` part of the URL).
  Expiry, maximum views (e.g. one-time link) and an optional passphrase are configurable. Share links can be revoked; the overview is under "Shares".
- **Import** from Chrome/Edge/Brave, Firefox, Safari/iCloud and Bitwarden (CSV) with preview, duplicate detection and
  encrypted transfer of passwords. The file is processed in the browser only.
- **Provider catalog** with 180+ common services (domain detection, login URL, category), plus suggestions in the provider dialog.
- New password status "Stored in vault" (set automatically).

**Security**
- The login lockout could be bypassed with a forged `X-Forwarded-For` header. The IP is now read from the right
  (`TRUST_PROXY_HOPS`), plus a global throttle.
- Sessions are tracked server-side: logging out revokes them immediately, "Log out all other sessions" is in the settings.
- Links from Baserow data are restricted to http(s).

**Update from 1.0:** see [docs/06-updating.md](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/06-updating.md#10--11)
