# Changelog

## 1.3.2

**Changed**
- The Docker image is now pinned to the 1.3 line (`ghcr.io/quadrix-hd/family-account-manager:1.3`) and v1 releases no longer
  publish `:latest`. Version 2 is a complete rewrite (Go, no Baserow) and will take over `:latest`; this release makes sure
  `docker compose pull` on a v1 installation never jumps to v2 by accident. Migrating to v2 is a deliberate step (see the v2 docs).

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
- **English documentation**; the German guides are now in [docs/de](docs/de/01-installation.md), the German README in [README.de.md](README.de.md).
- [CONTRIBUTING.md](CONTRIBUTING.md) with development setup, translation guide and PR checklist.

**CI**
- Route type generation (typegen) runs before the type check
- Updated GitHub Actions
- Dependabot updates are grouped

**Update from 1.2:** no schema changes, see [docs/06-updating.md](docs/06-updating.md#12--13)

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
- The scripts belong in the Baserow directory (e.g. `/opt/baserow`), see [docs/03](docs/03-backup-maintenance.md)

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

**Update from 1.0:** see [docs/06-updating.md](docs/06-updating.md#10--11)
