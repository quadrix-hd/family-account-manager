<div align="center">

<img src="src/app/icon.svg" width="72" alt="Logo" />

# Family Account Manager

**A self-hosted dashboard for all of your family's accounts, logins and digital access –<br/>with an end-to-end encrypted vault and one-time share links.**

[![CI](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.3.1-8b5cf6)
![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![Baserow](https://img.shields.io/badge/Baserow-3.0-5190ef)
![Docker](https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white)
![Selfhosted](https://img.shields.io/badge/selfhosted-100%25-22c55e)

🇩🇪 [Deutsche Version](README.de.md)

<img src="docs/screenshots/dashboard.png" alt="Dashboard" width="900" />

</div>

---

## Why?

Who has which account, with which email address, where is the password, is 2FA enabled, and how do you get back in when something goes wrong?
Family Account Manager answers these questions in **one** place. [Baserow](https://baserow.io) is the database,
the dashboard is a fast interface on top of it. Everything runs on your own server.

## Features

| | |
|---|---|
| 📊 **Dashboard** | Key figures, recently edited, incomplete accounts, accounts per person |
| 🗂️ **Accounts** | Table or card view, search, filters, sorting, bulk actions, duplicate, archive |
| 👨‍👩‍👧 **Master data** | Family members (avatar), providers (logo, login URL), categories (icon + color) |
| 🔐 **Vault (E2E)** | Password, 2FA secret with live code and secret note – encrypted in the browser (Argon2id + AES-256-GCM). The server and Baserow only ever see ciphertext |
| 🔗 **Share links** | Share credentials via link – end-to-end encrypted, with expiry, one-time access, optional passphrase and revocation |
| 📥 **Import** | Chrome, Edge, Brave, Firefox, Safari/iCloud and Bitwarden (CSV) including encrypted passwords, with preview and duplicate detection |
| 🏷️ **Provider catalog** | 180+ common services (Germany/EU focus) with domain detection, login URL and category |
| 🧩 **Gap detection** | Finds missing information: login, password, owner, recovery, login URL |
| ⌨️ **Command palette** | Global search with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> |
| 🌍 **Languages** | UI in English and German, switchable per user; Baserow schema with English or German table and field names |
| 🌗 **UI** | Dark (default) and light mode, responsive with mobile drawer |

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
</table>

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile view" width="260" /></p>

## Architecture

```
 Browser ──HTTPS──▶ Reverse proxy (Pangolin / Caddy / NPM / Traefik)
                        │
                        ▼
              ┌───────────────────┐  Docker network  ┌──────────────────────────┐
              │  Dashboard        │  baserow-shared  │  Baserow 3.0             │
              │  Next.js 16       │ ───── REST ────▶ │  + PostgreSQL 16 + Redis │
              │  (Node, non-root) │   DB token       │                          │
              └───────────────────┘                  └──────────────────────────┘
          Vault cryptography runs in the browser only – the server stores nothing but ciphertext.
```

- **Baserow** is the single source of truth; the schema is defined in [`schema/baserow-schema.json`](schema/baserow-schema.json) and created by a script.
- The **API token** stays on the server and is restricted to this one database.
- Cryptography, sessions, CSP and threat model in detail: [docs/05-architecture-security.md](docs/05-architecture-security.md)

## Installation

**Requirements:** a Linux server with Docker and the Compose plugin, and a (sub)domain with a reverse proxy for HTTPS.

### 1. Get the repository

```bash
sudo git clone https://github.com/quadrix-hd/family-account-manager.git /opt/family-account-manager
cd /opt/family-account-manager
docker network create baserow-shared        # shared network for dashboard + Baserow (once)
```

### 2. Start Baserow

Use the bundled Compose file or attach an existing Baserow instance (≥ 3.0) to the `baserow-shared` network.

```bash
cd infrastructure/baserow
cp .env.example .env && chmod 600 .env       # set passwords, SECRET_KEY and BASEROW_PUBLIC_URL
docker compose up -d
docker compose logs -f baserow               # wait for "Baserow is now available"
```

Then open Baserow in your browser and register the admin account.

### 3. Configure the dashboard

```bash
cd /opt/family-account-manager
cp .env.example .env && chmod 600 .env
docker compose pull                          # prebuilt image from ghcr.io – no local build needed

# Hash the login password → add ADMIN_PASSWORD_HASH and SESSION_SECRET to .env
docker compose run --rm -it dashboard node scripts/hash-password.mjs

# Create database, tables, fields and a restricted API token (English table/field names)
# → add the printed BASEROW_*_TABLE_ID, BASEROW_SCHEMA_LANG and BASEROW_API_TOKEN to .env
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --lang en
```

`--lang en` is recommended for English installations. Without it, tables and fields get German names (`BASEROW_SCHEMA_LANG=de`).

Also set in `.env`:

```env
PUBLIC_URL=https://accounts.example.com   # public address (used for share links)
TRUST_PROXY_HOPS=1                        # number of reverse proxies in front
APP_LOCALE=en                             # optional: default UI language (en|de)
```

### 4. Start

```bash
docker compose up -d
docker compose run --rm dashboard node scripts/seed-providers.mjs   # optional: add 180+ providers
curl -s http://127.0.0.1:3000/api/health                            # {"status":"ok"}
```

### 5. Reverse proxy

Point your domain to `http://<server>:3000`. If an SSO/auth layer sits in front, `/s/*`, `/api/share/open`
and `/_next/*` must be reachable **without** SSO, otherwise share links will not work.
Examples for Pangolin, Caddy and Nginx Proxy Manager: [docs/04-reverse-proxy-network.md](docs/04-reverse-proxy-network.md)

> [!IMPORTANT]
> Expose port 3000 (and Baserow's 8080) to the reverse proxy only – via binding (`DASHBOARD_BIND`) **and** firewall.
> Directly reachable ports bypass SSO and the IP-based login lockout.

The detailed step-by-step guide is in **[docs/01-installation.md](docs/01-installation.md)**.

## Updating

```bash
cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # back up first
cd /opt/family-account-manager
git pull                                     # only needed for docs/compose changes
docker compose pull
docker compose run --rm dashboard node scripts/setup-baserow.mjs --no-token   # add new fields/tables (only when the schema changed)
docker compose up -d
```

Version-specific notes: [docs/06-updating.md](docs/06-updating.md) · Changes: [CHANGELOG.md](CHANGELOG.md)

> [!TIP]
> Images for `linux/amd64` and `linux/arm64` are published to `ghcr.io/quadrix-hd/family-account-manager` on every release.
> To build the image yourself instead: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`

## Backup

```bash
cp infrastructure/baserow/{backup,restore}.sh /opt/baserow/     # into the directory of your Baserow Compose file
cd /opt/baserow
age-keygen -o ~/age-key.txt                                     # once, keep the key offline
BACKUP_AGE_RECIPIENT=$(grep -o 'age1[0-9a-z]*' ~/age-key.txt) ./backup.sh
```

Backups contain the Postgres dump, Baserow data, `.env` and the Compose file – encrypted with age or GPG.
Restore, cron and server migration: [docs/03-backup-maintenance.md](docs/03-backup-maintenance.md)

## Configuration

| Variable | Required | Description |
|---|:-:|---|
| `BASEROW_URL` | ✓ | Internal Baserow address, default `http://baserow` |
| `BASEROW_API_TOKEN` | ✓ | Database token (created by the setup script) |
| `BASEROW_*_TABLE_ID` | ✓ | IDs of Accounts, Persons, Categories, Providers (+ Shares, System for vault/share links) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` | ✓ | Login (hash via `hash-password.mjs`) |
| `SESSION_SECRET` | ✓ | At least 32 characters, signs the sessions |
| `PUBLIC_URL` | | Public address for share links |
| `TRUST_PROXY_HOPS` | | Number of reverse proxies in front of the dashboard (default 1) |
| `APP_LOCALE` | | Default UI language (`en`\|`de`). If unset: browser language, falling back to English. Users can switch with the language switcher |
| `BASEROW_SCHEMA_LANG` | | Language of the Baserow table/field names (`en`\|`de`, default `de`), printed by the setup script |
| `COMPLETENESS_IGNORE` | | Disable gap checks, e.g. `recovery,loginUrl` (possible: `login,password,owner,recovery,loginUrl`) |
| `CACHE_TTL_SECONDS` | | Cache for Baserow data (default 30) |
| `TZ` | | Time zone, default `Europe/Berlin` |
| `DASHBOARD_IMAGE` | | Docker image, default `ghcr.io/quadrix-hd/family-account-manager:latest` – pin a version like `:1.3.1` |

All variables with comments: [`.env.example`](.env.example)

## Security at a glance

- **Zero-knowledge vault:** the master password never leaves the browser; Argon2id → key, AES-256-GCM per account, recovery key, auto-lock
- **Share links:** key only in the `#` fragment (never sent to the server), optional passphrase, ciphertext is deleted after the last allowed view
- **Login:** scrypt hash, per-IP rate limit hardened against parallel attempts, server-side revocable sessions
- **Headers:** CSP with a per-request nonce, HSTS, `frame-ancestors 'none'`, `no-referrer`, `noindex`
- **Container:** non-root, read-only file system, `cap_drop: ALL`, no publicly exposed port required

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Documentation

| Document | Contents |
|---|---|
| [01 – Installation](docs/01-installation.md) | Complete walkthrough on a fresh server |
| [02 – Baserow setup](docs/02-baserow-setup.md) | Setup script, manual setup, fields, token, table IDs |
| [03 – Backup & maintenance](docs/03-backup-maintenance.md) | Backup, restore, cron, server migration |
| [04 – Reverse proxy & network](docs/04-reverse-proxy-network.md) | HTTPS, Pangolin, Caddy, NPM, firewall |
| [05 – Architecture & security](docs/05-architecture-security.md) | Structure, design decisions, crypto design, threat model |
| [06 – Updating](docs/06-updating.md) | Upgrading to new versions |

German documentation: [docs/de/](docs/de/01-installation.md)

## Project structure

```
├── src/
│   ├── app/                    Next.js App Router: pages, server actions, API routes
│   │   ├── (app)/              protected area (dashboard, accounts, people, …)
│   │   ├── s/[slug]/           public share page
│   │   └── api/                search, media, share/open, health
│   ├── components/             UI (shadcn/ui on Radix), vault, forms, command palette
│   ├── lib/
│   │   ├── baserow/            API client, mapping, repository with cache
│   │   ├── auth/               sessions, password hashing, rate limit
│   │   ├── crypto/             vault (Argon2id, AES-GCM), TOTP
│   │   ├── i18n/               translations (English/German), language selection, formatting
│   │   ├── import/             CSV parsers and import planning
│   │   └── domain/             completeness, search, validation
│   └── proxy.ts                access control + CSP in front of all routes
├── schema/baserow-schema.json  single source of truth for tables & fields
├── scripts/                    setup-baserow, hash-password, seed-providers, dev/ (mock + demo data)
├── infrastructure/baserow/     Compose, .env.example, backup.sh, restore.sh
└── docs/                       guides (English, German in docs/de/) + screenshots
```

## Development

No real Baserow instance needed – use the bundled mock:

```bash
npm install
npm run dev:mock                                   # mock Baserow on :8099 (admin@example.com / admin)
BASEROW_URL=http://localhost:8099 BASEROW_ADMIN_EMAIL=admin@example.com BASEROW_ADMIN_PASSWORD=admin \
  node scripts/setup-baserow.mjs --write-env .env.local
node scripts/hash-password.mjs                     # add the values to .env.local
npm run dev:seed                                   # sample data
npm run dev                                        # http://localhost:3000
```

`npm run lint` · `npm run typecheck` · `npm run build` · Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)

## Tech stack

[Next.js 16](https://nextjs.org) (App Router) · TypeScript · Tailwind CSS · [shadcn/ui](https://ui.shadcn.com) / Radix · Lucide ·
[jose](https://github.com/panva/jose) · [hash-wasm](https://github.com/Daninet/hash-wasm) (Argon2id) · Web Crypto API · zod · [Baserow](https://baserow.io) · Docker
