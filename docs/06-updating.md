# 06 – Updating to a new version

## General procedure

```bash
# 1. Backup (Baserow) – backup.sh lives in the Baserow directory, see docs/03
cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh
#    or without the script: docker compose exec -T db pg_dump -U baserow -d baserow -Fc > /root/baserow_$(date +%F).dump

# 2. Get the new version – .env is kept (it is not part of the repository)
cd /opt/family-account-manager && git pull
#    (installed from ZIP: extract the new version over the old one: cd /opt && unzip -o family-account-manager-<version>.zip)

# 3. Pull the new image (prebuilt on ghcr.io)
cd /opt/family-account-manager && docker compose pull

# 4. Add missing tables/fields in Baserow (idempotent, does not change data) – only needed when the schema changed
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --no-token

# 5. Copy new variables from .env.example into .env, then start
docker compose up -d
```

## 1.3.0 → 1.3.1

From now on the image is prebuilt on ghcr.io – no more `docker compose build`. Switch once:

```bash
cd /opt/family-account-manager
git pull                      # new docker-compose.yml points to ghcr.io
docker compose pull && docker compose up -d
docker image rm family-account-manager:latest 2>/dev/null || true   # old locally built image
```

Future updates: `docker compose pull && docker compose up -d`.

## 1.2 → 1.3

No schema changes; `setup-baserow.mjs` does not need to run. There are two new optional variables:

| Variable | Effect |
|---|---|
| `APP_LOCALE` | Default UI language (`en` or `de`). If unset, the browser language decides, falling back to English. Each user can switch the language themselves. |
| `BASEROW_SCHEMA_LANG` | Language of the table and field names in Baserow (`en` or `de`, default `de`) |

Nothing to do for existing (German) installations. To keep the UI in German regardless of the browser language, set `APP_LOCALE=de`.

## 1.1 → 1.2

No schema changes and no new required variables. In `COMPLETENESS_IGNORE`, `email` and `username` have been merged
into `login` (old values keep working).

The backup scripts have changed and belong in the Baserow directory:

```bash
cp /opt/family-account-manager/infrastructure/baserow/{backup,restore}.sh /opt/baserow/
```

They now require an encryption recipient (`BACKUP_AGE_RECIPIENT` or `BACKUP_GPG_RECIPIENT`), see [03 – Backup](03-backup-maintenance.md).

## 1.0 → 1.1

**Step 4** creates the tables **Shares** and **System**, the field **Vault (encrypted)** in Accounts and the
option "Stored in vault". At the end, the script prints two new IDs. Add them and the new options to `.env`:

```env
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
PUBLIC_URL=https://accounts.example.com     # address under which share links should work
TRUST_PROXY_HOPS=1                          # 1 = one reverse proxy (Pangolin) in front
```

The existing database token does not need to be renewed: it applies to the whole database and therefore covers the new tables.

After the update all sessions are logged out (new session format), so you need to log in again once.

**Afterwards:** click **"Set up vault"** in the sidebar, choose a master password and **save the recovery key**.

**Share links with Pangolin auth:** if Pangolin authentication sits in front of the dashboard, recipients must be able to reach the
share page without logging in. In the Pangolin resource, create rules that let these paths through **without auth**:

| Path | Purpose |
|---|---|
| `/s/*` | Share page |
| `/api/share/open` | Returns the encrypted content |
| `/_next/*` | JavaScript/CSS of the page |

Everything else stays behind Pangolin. The paths themselves are safe: without the key in the link the content is unreadable,
access is rate-limited, and invalid links always return the same response.
