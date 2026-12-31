<div align="center">

<img src="web/public/favicon.svg" width="72" alt="Logo" />

# Family Account Manager

**A self-hosted dashboard for all of your family's accounts, logins and digital access –<br/>with an end-to-end encrypted vault and one-time share links.**

[![CI](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml)
[![Release image](https://github.com/quadrix-hd/family-account-manager/actions/workflows/release.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/pkgs/container/family-account-manager)
![Version](https://img.shields.io/badge/version-2.0.0-8b5cf6)
![Go](https://img.shields.io/badge/Go-1.24-00add8?logo=go&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ed?logo=docker&logoColor=white)
![Selfhosted](https://img.shields.io/badge/selfhosted-100%25-22c55e)

🇩🇪 [Deutsche Version](README.de.md)

<img src="docs/screenshots/dashboard.png" alt="Dashboard" width="900" />

</div>

---

## Why?

Who has which account, with which email address, where is the password, is 2FA enabled, and how do you get back in when something goes wrong?
Family Account Manager answers these questions in **one** place – on your own server.

**Version 2** is a complete rewrite: a single Go binary with the web UI built in, all data encrypted at rest,
installed with one command and configured in the browser. No external database, ~20 MB image, a few dozen MB of RAM.

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

## Features

| | |
|---|---|
| 📊 **Dashboard** | Key figures, recently edited, incomplete accounts, accounts per person |
| 🗂️ **Accounts** | Table or card view, search, filters, sorting, bulk actions, duplicate, archive |
| 👨‍👩‍👧 **Master data** | Family members (avatar), providers (logo, login URL), categories (icon + color) |
| 🔐 **Vault (E2E)** | Password, 2FA secret with live code and secret note – encrypted in the browser (Argon2id + AES-256-GCM). The server only ever sees ciphertext |
| 🔗 **Share links** | Share credentials via link – end-to-end encrypted, with expiry, one-time access, optional passphrase and revocation |
| 📥 **Import** | Chrome, Edge, Brave, Firefox, Safari/iCloud and Bitwarden (CSV) including encrypted passwords, with preview and duplicate detection |
| 🏷️ **Provider catalog** | 180+ common services (Germany/EU focus) with domain detection, login URL and category |
| 🧩 **Gap detection** | Finds missing information: login, password, owner, recovery, login URL |
| ⌨️ **Command palette** | Global search with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> |
| 🌍 **Languages** | UI in English and German, switchable per user |
| 🌗 **UI** | Dark (default) and light mode, responsive with mobile drawer |

**New in v2**

| | |
|---|---|
| 📦 **Single container** | One static Go binary (standard library only) with the web UI embedded. No Baserow, no PostgreSQL, no Redis |
| 🔒 **Encrypted at rest** | All data – metadata, images, sessions, audit log – in one AES-256-GCM encrypted store file |
| 🧙 **Setup wizard** | One-command install, then admin account, app name, public URL and language in the browser |
| 📱 **TOTP login** | Optional two-factor login with authenticator app and recovery codes |
| 🧾 **Audit log** | Logins, failed attempts, share link access, backups, settings changes |
| 🖥️ **Session management** | See and revoke active sessions, sign out everywhere else |
| 💾 **Backups** | Passphrase-encrypted backup download and restore in the UI, plus automatic hourly snapshots |
| 🔁 **v1 migration** | Imports everything from a v1 installation (Baserow) in the setup wizard – the vault opens with the same master password |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/accounts.png" alt="Account list" /><p align="center"><sub>Account list with filters</sub></p></td>
    <td width="50%"><img src="docs/screenshots/account-detail.png" alt="Account detail" /><p align="center"><sub>Detail page with vault and live 2FA code</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/share-dialog.png" alt="Create share link" /><p align="center"><sub>Creating a share link</sub></p></td>
    <td><img src="docs/screenshots/share-public.png" alt="Public share page" /><p align="center"><sub>What the recipient sees</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/search.png" alt="Command palette" /><p align="center"><sub>Global search (Ctrl + K)</sub></p></td>
    <td><img src="docs/screenshots/dashboard-light.png" alt="Light mode" /><p align="center"><sub>Light mode</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/incomplete.png" alt="Incomplete accounts" /><p align="center"><sub>Missing information at a glance</sub></p></td>
    <td><img src="docs/screenshots/people.png" alt="Family members" /><p align="center"><sub>Family members</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/setup.png" alt="Setup wizard" /><p align="center"><sub>Setup wizard after the one-command install</sub></p></td>
    <td><img src="docs/screenshots/settings-security.png" alt="Security settings" /><p align="center"><sub>Two-factor sign-in and active sessions</sub></p></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile view" width="260" /></p>

## Architecture

```
 Browser ──HTTPS──▶ Reverse proxy (Caddy / NPM / Traefik / Pangolin)
   │                     │
   │                     ▼  127.0.0.1:3000
   │        ┌──────────────────────────────────────────────┐
   │        │  fam – one Go binary (distroless, uid 65532) │
   │        │  ├─ embedded React SPA                       │
   │        │  ├─ JSON API (sessions, CSRF, rate limits)   │
   │        │  └─ encrypted store ─── AES-256-GCM ───┐     │
   │        └────────────────────────────────────────│─────┘
   │                                                 ▼
   │                         ./data/store.fam · media/ · snapshots/
   │                         (key: FAM_SECRET_KEY in .env – kept separately)
   │
   └─ Vault: Argon2id + AES-256-GCM in the browser – the server stores only ciphertext.
```

- **One process, one file:** the whole data set is held in memory and written atomically (write → fsync → rename) to `store.fam`.
- **Two layers of encryption:** the store is encrypted at rest with a key derived from `FAM_SECRET_KEY`; passwords, 2FA secrets and secret notes are additionally end-to-end encrypted in the browser with your master password.
- Details, threat model and crypto design: [docs/05-architecture-security.md](docs/05-architecture-security.md)

## Quick start

**Requirements:** a Linux server (amd64 or arm64). Docker is installed by the script if you want.

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

The installer

1. checks for Docker and the Compose plugin (and offers to install Docker),
2. asks for the install directory (default `/opt/family-account-manager`), bind address, port, reverse proxy and time zone,
3. writes `docker-compose.yml` and a `.env` with a freshly generated encryption key (`chmod 600`),
4. creates `data/` owned by the container user (uid 65532), pulls the image and starts it,
5. prints a one-time link like `http://<server>:3000/setup#token=…` – open it and finish the **setup wizard** in your browser.

> [!IMPORTANT]
> Back up the `FAM_SECRET_KEY` from `.env` **separately** from your data (e.g. in a password manager). Without it, `./data` cannot be decrypted.

Want to read the script first? `curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh && less install.sh && sh install.sh`.
Unattended installs: `FAM_NONINTERACTIVE=1 FAM_DIR=/opt/fam FAM_PORT=3000 FAM_BIND=127.0.0.1 sh install.sh` – see [docs/01-installation.md](docs/01-installation.md).

### Manual install (Docker Compose)

```bash
sudo mkdir -p /opt/family-account-manager && cd /opt/family-account-manager
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.yml
sudo curl -fsSL -o .env https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/.env.example
sudo sed -i "s|^FAM_SECRET_KEY=.*|FAM_SECRET_KEY=$(openssl rand -base64 32)|" .env && sudo chmod 600 .env
sudo mkdir -p data && sudo chown 65532:65532 data && sudo chmod 700 data
sudo docker compose up -d
sudo cat data/setup-token        # → open http://127.0.0.1:3000/setup#token=<token>
```

### Reverse proxy

Put the app behind a reverse proxy with HTTPS and keep port 3000 bound to `127.0.0.1` (or firewalled).
If an SSO/auth layer sits in front, these paths must stay reachable **without** SSO for share links to work:
`/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config`.
Examples for Caddy, Nginx Proxy Manager, Traefik and Pangolin: [docs/04-reverse-proxy.md](docs/04-reverse-proxy.md)

## Updating

```bash
cd /opt/family-account-manager
sudo docker compose pull && sudo docker compose up -d
```

Or simply run the installer again – it detects the existing installation and updates it.
Pin a version with `FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:2.0.0` in `.env`.
Version notes: [docs/06-updating.md](docs/06-updating.md) · Changes: [CHANGELOG.md](CHANGELOG.md)

> [!WARNING]
> **Still running v1 (Baserow)?** Do not just pull `:latest` – it is v2 now and does not read the v1 configuration.
> Pin `DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3` in your v1 `.env` and follow the
> [migration guide](docs/07-migration-from-v1.md).

## Backup

Two complementary ways, both described in [docs/03-backup-restore.md](docs/03-backup-restore.md):

- **In the app:** *Settings → Backup* downloads a `.fambak` file encrypted with a passphrase of your choice. It can be restored on any installation, independent of the server key.
- **On the server:** copy the `data/` directory (store, images, snapshots). It is encrypted with `FAM_SECRET_KEY`, so keep a copy of `.env` (or at least the key) **in a different place** – data and key together are needed for a restore, and should never sit in the same backup.

In addition, the app keeps hourly snapshots of the store in `data/snapshots/` (last 48).

## Configuration

Only infrastructure settings are environment variables (in `.env`). App name, public URL, default language, completeness rules,
vault auto-lock, users and 2FA are configured in the browser.

| Variable | Default | Description |
|---|---|---|
| `FAM_SECRET_KEY` | – | **Required.** 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts the store at rest. Never change it on an existing installation |
| `FAM_BIND` | `127.0.0.1` | Host address the port is published on (Compose) |
| `FAM_PORT` | `3000` | Host port (Compose) |
| `FAM_TRUST_PROXY_HOPS` | `1` | Number of reverse proxies in front – used for the client IP in rate limits. `0` = no proxy |
| `FAM_COOKIE_SECURE` | `auto` | `Secure` cookie flag: `auto` (when served via HTTPS), `true`, `false` |
| `FAM_SESSION_MAX_AGE` | `168h` | Absolute session lifetime |
| `FAM_SESSION_IDLE` | `24h` | Idle timeout |
| `FAM_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` (JSON logs, no secrets) |
| `TZ` | `Europe/Berlin` | Time zone |
| `FAM_IMAGE` | `…:latest` | Docker image – pin a version like `ghcr.io/quadrix-hd/family-account-manager:2.0.0` |
| `FAM_DATA_DIR` / `FAM_LISTEN` | `/data` / `:3000` | Set in the image; only relevant when running the binary without Docker |

All options with comments: [`.env.example`](.env.example) · Details: [docs/02-configuration.md](docs/02-configuration.md)

## Security at a glance

- **Encryption at rest:** the whole store and every uploaded image are encrypted with AES-256-GCM (keys derived via HKDF-SHA256 from `FAM_SECRET_KEY`)
- **Zero-knowledge vault:** the master password never leaves the browser; Argon2id → key, AES-256-GCM per account, recovery key, auto-lock
- **Share links:** key only in the `#` fragment (never sent to the server), server stores only a hash of the link token, optional passphrase, ciphertext deleted after the last allowed view
- **Login:** PBKDF2-SHA256 (600 000 iterations), optional TOTP with recovery codes, per-IP and per-user lockout, progressive delay, revocable server-side sessions
- **Web:** strict CSP without inline scripts, CSRF header + origin check, `SameSite=Strict` cookies, HSTS, `frame-ancestors 'none'`, `no-referrer`
- **Setup token:** the first-run wizard only works with the one-time token from `data/setup-token`
- **Container:** distroless, non-root (uid 65532), read-only root file system, `cap_drop: ALL`, `no-new-privileges`, port bound to `127.0.0.1`
- **Audit log** of security-relevant events, no secrets in logs

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Migrating from v1

v1 (Next.js + Baserow) lives on in the [`v1` branch](https://github.com/quadrix-hd/family-account-manager/tree/v1).
Install v2 next to it, choose **"Migrate from v1"** in the setup wizard and enter the Baserow URL, token and table IDs from your v1 `.env`.
Row IDs are preserved, so the vault opens with your existing master password.
Step by step: [docs/07-migration-from-v1.md](docs/07-migration-from-v1.md)

## Documentation

| Document | Contents |
|---|---|
| [01 – Installation](docs/01-installation.md) | One-command installer, manual install, uninstall |
| [02 – Configuration](docs/02-configuration.md) | Environment variables, settings in the UI, CLI commands |
| [03 – Backup & restore](docs/03-backup-restore.md) | In-app backups, data directory, snapshots, server migration |
| [04 – Reverse proxy](docs/04-reverse-proxy.md) | HTTPS, Caddy, Nginx Proxy Manager, Traefik, Pangolin, SSO |
| [05 – Architecture & security](docs/05-architecture-security.md) | Structure, crypto design, threat model |
| [06 – Updating](docs/06-updating.md) | Updates, version pinning, rollback |
| [07 – Migration from v1](docs/07-migration-from-v1.md) | Moving from Baserow to v2 |

German documentation: [docs/de/](docs/de/01-installation.md)

## Project structure

```
├── cmd/fam/                entrypoint and CLI (serve, healthcheck, reset-password, …)
├── internal/
│   ├── config/             environment parsing
│   ├── crypt/              at-rest encryption, HKDF, PBKDF2, TOTP, tokens
│   ├── store/              data model, encrypted store file, snapshots, media
│   ├── auth/               sessions, login flow, rate limiting
│   ├── httpapi/            router, middleware (headers, CSRF, auth, limits), handlers
│   ├── setup/              setup token and wizard
│   ├── migrate/            import from v1 (Baserow REST API)
│   ├── backup/             passphrase-encrypted backups
│   ├── audit/              audit log
│   └── web/                embedded SPA (go:embed)
├── web/                    Vite + React 19 + TypeScript + Tailwind SPA
│   └── src/lib/            api client, i18n, vault crypto, import, domain logic
├── install.sh              one-command installer
├── Dockerfile              node → go → distroless
├── docker-compose.yml      runtime
└── docs/                   guides (English, German in docs/de/) + screenshots
```

## Development

Requirements: Go ≥ 1.24, Node.js 22.

```bash
make run                               # builds web + binary, runs on http://127.0.0.1:3000 with ./data

# or with hot reload for the UI:
make web                               # once – go:embed needs a web build
FAM_DATA_DIR=./data FAM_TRUST_PROXY_HOPS=0 go run ./cmd/fam serve   # terminal 1: API on :3000
cd web && npm run dev                  # terminal 2: Vite on :5173, proxies /api to :3000
```

`make test` · `make lint` · `make docker` · Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)

## Tech stack

[Go](https://go.dev) (standard library only) · [React 19](https://react.dev) · [Vite](https://vite.dev) · TypeScript · Tailwind CSS ·
[shadcn/ui](https://ui.shadcn.com) / Radix · Lucide · [hash-wasm](https://github.com/Daninet/hash-wasm) (Argon2id) · Web Crypto API ·
[distroless](https://github.com/GoogleContainerTools/distroless) · Docker
