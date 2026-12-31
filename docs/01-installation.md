# 01 – Installation

Family Account Manager v2 is a single container. All data lives in one directory (`data/`), configuration in one file (`.env`).

**Requirements**

- Linux server, `amd64` or `arm64` (a VM, LXC container with Docker, Raspberry Pi 4/5 …)
- Docker Engine with the Compose plugin – the installer can install Docker for you
- For access from outside your home network: a (sub)domain and a reverse proxy with HTTPS ([04 – Reverse proxy](04-reverse-proxy.md))

Resource usage: ~20 MB image, typically 20–50 MB RAM.

## Option A – one-command installer (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Prefer to read the script before running it:

```bash
curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh
less install.sh
sh install.sh
```

### What the installer does

| Step | Details |
|---|---|
| Privileges | Runs as root or uses `sudo` |
| Docker | Checks Docker, the daemon and the Compose plugin. If Docker is missing, it asks before installing it via the official script `get.docker.com` |
| Questions | Install directory (`/opt/family-account-manager`), bind address (`127.0.0.1`), port (`3000`, the next free one is suggested), reverse proxy yes/no (→ `FAM_TRUST_PROXY_HOPS`), time zone (from the system) |
| Files | Downloads `docker-compose.yml`, writes `.env` with a new `FAM_SECRET_KEY` (mode `600`) |
| Data directory | Creates `data/` owned by uid/gid `65532` (the container user) with mode `700` |
| Start | `docker compose pull && docker compose up -d`, waits for `/api/health` |
| Result | Prints the setup link `http://<server>:<port>/setup?token=…` and reminds you to back up the key |

**Bind address:** `127.0.0.1` means only programs on the same server (your reverse proxy) can reach the app – the safest choice.
`0.0.0.0` makes it reachable from your whole network; then a firewall should allow only your reverse proxy
(directly reachable ports bypass an SSO in front and allow clients to fake their IP for the login rate limit).

**SSH tunnel:** if the app is bound to `127.0.0.1` and your reverse proxy is not set up yet, open the setup through a tunnel:

```bash
ssh -L 3000:127.0.0.1:3000 user@your-server     # then open http://127.0.0.1:3000/setup?token=… locally
```

### Running it again

If the directory already contains a v2 installation, the installer offers to **update** it: it downloads the latest
`docker-compose.yml` (the previous one is kept as `docker-compose.yml.bak-<date>`), pulls the image and restarts the container.
`.env` and `data/` are never touched. Put your own Compose changes in `docker-compose.override.yml` – Docker Compose merges it automatically.

If the directory contains a **v1** installation (Baserow variables in `.env`), the installer refuses to use it and suggests
`/opt/family-account-manager-v2` – see [07 – Migration from v1](07-migration-from-v1.md).

### Non-interactive installation

All questions can be answered via environment variables. Without a terminal (e.g. in Ansible or cloud-init), the defaults are used automatically.

| Variable | Default | Meaning |
|---|---|---|
| `FAM_NONINTERACTIVE` | `0` | `1` = never ask |
| `FAM_DIR` | `/opt/family-account-manager` | Install directory |
| `FAM_BIND` | `127.0.0.1` | Bind address |
| `FAM_PORT` | `3000` | Host port |
| `FAM_TRUST_PROXY_HOPS` | `1` with `127.0.0.1`, otherwise `0` | Reverse proxies in front |
| `FAM_TZ` | system time zone | Time zone |
| `FAM_IMAGE` | – | Pin an image, e.g. `ghcr.io/quadrix-hd/family-account-manager:2.0.0` |
| `FAM_INSTALL_DOCKER` | `0` | `1` = install Docker without asking if missing |
| `FAM_REF` | `main` | Git branch/tag to download `docker-compose.yml` from |

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh \
  | sudo FAM_NONINTERACTIVE=1 FAM_DIR=/opt/fam FAM_PORT=3000 FAM_BIND=127.0.0.1 sh
```

## Option B – manual installation with Docker Compose

```bash
sudo mkdir -p /opt/family-account-manager && cd /opt/family-account-manager
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.yml
sudo curl -fsSL -o .env https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/.env.example

# Generate the encryption key and protect the file
sudo sed -i "s|^FAM_SECRET_KEY=.*|FAM_SECRET_KEY=$(openssl rand -base64 32)|" .env
sudo chmod 600 .env

# The container runs as uid/gid 65532 and must own the data directory
sudo mkdir -p data && sudo chown 65532:65532 data && sudo chmod 700 data

sudo docker compose up -d
sudo docker compose logs fam | grep -i setup      # or: sudo cat data/setup-token
```

Open `http://127.0.0.1:3000/setup?token=<token>`.

> [!NOTE]
> **Permission denied on `/data`?** The data directory is not owned by uid 65532. Fix it with
> `sudo chown -R 65532:65532 data`. Alternatively, run the container with your own user by adding
> `user: "1000:1000"` to the service in `docker-compose.override.yml` and owning `data/` accordingly.

### Without Compose

```bash
docker run -d --name fam --restart unless-stopped \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
  -p 127.0.0.1:3000:3000 -v /opt/fam/data:/data --env-file /opt/fam/.env \
  ghcr.io/quadrix-hd/family-account-manager:latest
```

## The setup wizard

On first start, the server creates a random **setup token**, writes it to `data/setup-token` (mode `600`) and logs the setup URL once.
Without this token nobody can claim your fresh installation – even if it is reachable from the internet.

The wizard asks for:

1. **Language** of the wizard and default language of the installation
2. **Start:** fresh installation or **migrate from v1** ([07](07-migration-from-v1.md))
3. **Admin account:** username and password (at least 12 characters)
4. **App:** name and public URL (e.g. `https://accounts.example.com` – used in share links), optional default categories

After completing the setup you are logged in, the token file is deleted and the setup endpoint is closed for good.
Recommended next steps: set up the **vault** (master password + recovery key), enable **two-factor login** under
*Settings → Security*, create a first **backup** ([03](03-backup-restore.md)).

## Uninstall

```bash
cd /opt/family-account-manager
sudo docker compose down            # stops and removes the container and network
sudo rm -rf /opt/family-account-manager   # deletes .env AND all data – irreversible!
sudo docker image rm ghcr.io/quadrix-hd/family-account-manager:latest
```

Create a backup first if you might need the data again.

## Troubleshooting

| Symptom | Cause / solution |
|---|---|
| Container restarts, log says `permission denied` for `/data` | `sudo chown -R 65532:65532 data` |
| Log warns that `FAM_SECRET_KEY` is not set | The server generated `data/secret.key` – key and data now sit together. Move the key into `.env` ([02](02-configuration.md#fam_secret_key)) |
| `invalid_setup_token` | Use the current token from `data/setup-token` (or from the log: `docker compose logs fam`) |
| Setup link does not open | App bound to `127.0.0.1` – use your reverse proxy or the SSH tunnel above |
| Login loop on plain HTTP | `FAM_COOKIE_SECURE=true` without HTTPS – set it to `auto` |
| Port already in use | Change `FAM_PORT` in `.env`, then `docker compose up -d` |
| Locked out (forgot password / lost 2FA device) | `fam reset-password` / `fam disable-totp` with the container stopped ([02](02-configuration.md#cli-commands)) |
