# 01 – Installation on a home server

Requirements: a Linux server (Debian/Ubuntu or similar) with internet access. **Nothing** is assumed to be preinstalled.

## 1. Install Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # log out and back in once afterwards
docker version && docker compose version
```

> Docker bypasses `ufw` rules for published ports. That is why both stacks bind to `127.0.0.1` only by default. They are then reachable through the reverse proxy (see [04](04-reverse-proxy-network.md)).

## 2. Get the project

```bash
sudo git clone https://github.com/quadrix-hd/family-account-manager.git /opt/family-account-manager
cd /opt/family-account-manager
```

## 3. Shared Docker network

The dashboard and Baserow are **two independent Compose projects**. They talk to each other over an external network:

```bash
docker network create baserow-shared
```

## 4. Start Baserow

```bash
cd infrastructure/baserow
cp .env.example .env && chmod 600 .env
```

Set in `.env`:

| Variable | Value |
|---|---|
| `BASEROW_PUBLIC_URL` | Address used in the browser, e.g. `https://baserow.example.com`. Must match exactly! |
| `SECRET_KEY` | `openssl rand -hex 32` – **never change it, always back it up** |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `REDIS_PASSWORD` | `openssl rand -hex 24` |
| `BASEROW_BIND` / `BASEROW_PORT` | Default `127.0.0.1:8080`. If the reverse proxy runs on another host, enter the server's LAN IP and allow only the proxy (e.g. Newt) through the firewall. |

```bash
docker compose up -d
docker compose ps                 # all three containers "healthy"/"running"
docker compose logs -f baserow    # wait for "Baserow is now available" (the first start takes a few minutes)
```

Then open `BASEROW_PUBLIC_URL` in your browser (for a first test without a proxy: `http://127.0.0.1:8080`, e.g. through an SSH tunnel `ssh -L 8080:127.0.0.1:8080 server`).

**Create the admin account:** register on the start page. The **first** registered user automatically becomes the instance admin. Afterwards, disable "Allow new signups" under *Admin → Settings*.

## 5. Configure the dashboard

```bash
cd /opt/family-account-manager
cp .env.example .env && chmod 600 .env
docker compose pull      # prebuilt image from ghcr.io (amd64 + arm64)
```

**Set the login password:**

```bash
docker compose run --rm -it dashboard node scripts/hash-password.mjs
```

Copy the printed lines `ADMIN_PASSWORD_HASH=…` and `SESSION_SECRET=…` into `.env`.

**Create the Baserow schema automatically:**

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --lang en
```

`--lang en` creates English table and field names (`Accounts`, `People`, `Providers`, …). Without it, the names are German.
The schema language is independent of the UI language and cannot be switched later without renaming the tables and fields in Baserow,
so choose it now.

The script asks for your Baserow email and password (not stored) and creates the database, six tables, all fields, relations, select options and the default categories. It also creates a **token restricted to this database**. At the end it prints these values:

```
BASEROW_ACCOUNTS_TABLE_ID=…
BASEROW_PERSONS_TABLE_ID=…
BASEROW_CATEGORIES_TABLE_ID=…
BASEROW_PROVIDERS_TABLE_ID=…
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
BASEROW_SCHEMA_LANG=en
BASEROW_API_TOKEN=…
```

→ add them to the dashboard's `.env`. `BASEROW_URL` stays `http://baserow` (the internal name on the `baserow-shared` network). Also set:

```env
PUBLIC_URL=https://accounts.example.com   # public address – used for share links
TRUST_PROXY_HOPS=1                        # number of reverse proxies in front (Pangolin = 1)
APP_LOCALE=en                             # optional: default UI language (en|de)
```

| Variable | Meaning |
|---|---|
| `BASEROW_SCHEMA_LANG` | Language of the table and field names in Baserow (`en` or `de`, default `de`). Must match what the setup script created. |
| `APP_LOCALE` | Default UI language for this installation (`en` or `de`). If unset, the browser language decides, falling back to English. Each user can switch the language in the sidebar, in the settings and on the login page (stored in a cookie). |

Optionally add 180+ common providers: `docker compose run --rm dashboard node scripts/seed-providers.mjs`

Details, manual setup and background: [02 – Baserow setup](02-baserow-setup.md).

## 6. Start the dashboard

```bash
docker compose up -d
docker compose ps
docker compose logs -f dashboard
```

Open `http://127.0.0.1:3000` or go through the reverse proxy. Under **Settings** the app shows the connection status and a **schema check**.

## 7. Reverse proxy / HTTPS

Publish both services via HTTPS, e.g.:

- `https://baserow.example.com` → `http://<server>:8080`
- `https://accounts.example.com` → `http://<server>:3000`

Examples for Pangolin, Caddy and Nginx Proxy Manager: [04](04-reverse-proxy-network.md).

> The dashboard contains sensitive data. Do not expose it to the open internet without HTTPS and without an additional layer of protection (VPN, SSO in front, IP allowlist).

## 8. Set up backups

```bash
cd /opt/family-account-manager/infrastructure/baserow
BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # test (key: age-keygen -o ~/age-key.txt)
crontab -e             # 15 3 * * * cd /opt/family-account-manager/infrastructure/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
```

Details and encryption: [03 – Backup & maintenance](03-backup-maintenance.md).

## Useful commands

| Purpose | Command |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f` |
| Restart | `docker compose restart` |
| Stop | `docker compose down` (data stays in the volumes) |
| Dashboard update | `docker compose pull && docker compose up -d` |
