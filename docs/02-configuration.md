# 02 – Configuration

v2 separates two kinds of settings:

- **Infrastructure** (encryption key, network, proxy, cookies, sessions, logging) → environment variables in `.env`
- **Application** (app name, public URL, default language, completeness rules, vault auto-lock, users, 2FA) → in the browser, stored encrypted in the data store

After changing `.env`, apply it with `docker compose up -d` (Compose recreates the container).

## Environment variables

| Variable | Default | Description |
|---|---|---|
| [`FAM_SECRET_KEY`](#fam_secret_key) | – | **Required in production.** 32 random bytes, base64 (standard or URL-safe) |
| `FAM_BIND` | `127.0.0.1` | Compose only: host address the port is published on |
| `FAM_PORT` | `3000` | Compose only: host port |
| [`FAM_TRUST_PROXY_HOPS`](#fam_trust_proxy_hops) | `1` | Number of reverse proxies in front of the app |
| [`FAM_COOKIE_SECURE`](#fam_cookie_secure) | `auto` | `auto`, `true` or `false` |
| `FAM_SESSION_MAX_AGE` | `168h` | Absolute session lifetime (Go duration: `12h`, `30m`, `720h`) |
| `FAM_SESSION_IDLE` | `24h` | A session expires after this time without activity |
| `FAM_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`. Logs are JSON on stdout and never contain passwords, tokens or query strings |
| `TZ` | `Europe/Berlin` | Time zone (IANA name, e.g. `America/New_York`) |
| `FAM_IMAGE` | `ghcr.io/quadrix-hd/family-account-manager:latest` | Compose only: image to run – pin a version for controlled updates |
| `FAM_DATA_DIR` | `/data` | Data directory (set in the image) |
| `FAM_LISTEN` | `:3000` | Listen address inside the container (set in the image) |

### `FAM_SECRET_KEY`

The master key for encryption at rest. Two keys are derived from it with HKDF-SHA256 – one for the store file, one for uploaded images.

```bash
openssl rand -base64 32
# or with the image itself:
docker run --rm ghcr.io/quadrix-hd/family-account-manager:latest gen-key
```

- **Back it up separately from `data/`.** A backup of `data/` is useless without the key; key and data together reveal everything except the vault contents.
- **Never change it** on an existing installation – the store can no longer be decrypted. To move to a new key, export an in-app backup, install fresh with the new key and restore the backup.
- **If it is not set**, the server generates a key into `data/secret.key` (mode `600`) and the UI shows a warning, because key and data now sit in the same place (and in the same backups). To fix it: copy the value from `data/secret.key` into `FAM_SECRET_KEY` in `.env`, run `docker compose up -d`, check that the app works, then delete `data/secret.key`.

### `FAM_TRUST_PROXY_HOPS`

Decides how the client IP is determined. The rate limits for login, TOTP, setup and share links, the session list and the audit log depend on it.
The app takes the address that is *n* entries from the **right** of `X-Forwarded-For`, so a client cannot spoof it by sending its own header.

| Setup | Value |
|---|---|
| No proxy, accessed directly | `0` |
| Caddy, Nginx Proxy Manager, Traefik in front | `1` |
| Pangolin (Traefik → Newt tunnel) | `1` |
| Cloudflare (proxied) → Caddy | `2` |

Too high a value lets clients fake their IP; too low a value makes all users appear with the proxy's IP (and lock each other out).

### `FAM_COOKIE_SECURE`

`auto` marks the session cookie as `Secure` when the request came in via HTTPS – directly or with `X-Forwarded-Proto: https` from a trusted proxy hop.
Use `true` to enforce it, `false` only for local tests over plain HTTP. With `true` and plain HTTP, login does not work (the browser drops the cookie).

## Settings in the browser

| Where | What |
|---|---|
| *Settings → General* | App name, public URL (used for share links), completeness checks to ignore, vault auto-lock |
| *Settings → Security* | Change password (signs out all other sessions), two-factor login (TOTP + 10 recovery codes), active sessions |
| *Settings → Vault* | Set up the vault, change the master password, new recovery key |
| *Settings → Language* | Default language of the installation (each user can switch in the sidebar) |
| *Settings → Backup* | Download / restore an encrypted backup ([03](03-backup-restore.md)) |
| *Settings → Migration* | Import from a v1 installation ([07](07-migration-from-v1.md)) |
| *Settings → Audit log* | Security-relevant events (newest first) |

## CLI commands

The `fam` binary has a few maintenance commands. The running server holds an exclusive lock on the store,
so commands that change data are run with the container **stopped**:

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo docker compose run --rm fam reset-password admin   # prints a new random password
sudo docker compose run --rm fam disable-totp admin     # turns off two-factor login for this user
sudo docker compose up -d
```

| Command | Purpose |
|---|---|
| `fam serve` | Run the server (default) |
| `fam healthcheck` | Checks `/api/health` on localhost – used by the Docker health check |
| `fam reset-password <user>` | Sets and prints a new random password |
| `fam disable-totp <user>` | Disables TOTP for a user (lost authenticator) |
| `fam gen-key` | Prints a new random `FAM_SECRET_KEY` |

Resetting the login password does **not** affect the vault – the vault master password cannot be reset, only replaced via the recovery key.

## Custom Compose changes

Do not edit `docker-compose.yml` – it is replaced on updates by the installer. Create `docker-compose.override.yml` next to it instead:

```yaml
services:
  fam:
    networks: [default, proxy]     # e.g. join your reverse proxy's network
networks:
  proxy:
    external: true
```

Docker Compose loads the override automatically.
