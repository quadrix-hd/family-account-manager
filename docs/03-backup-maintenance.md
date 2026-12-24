# 03 – Backup & maintenance

All user data lives in **Baserow** (Postgres + the data directory `/baserow/data` with uploads). The dashboard is stateless; the only thing to back up there is its `.env`.

> **Backups contain sensitive family data.** Store them encrypted (GPG or age), with file permissions `600`, and never unencrypted in the cloud. Keep the decryption key separately (e.g. in your password manager).

## Vault & backups

Passwords, 2FA secrets and secret notes are stored in Baserow in **encrypted** form only, so they are encrypted in the backup as well.
To restore them you **also** need your master password or the recovery key – and the age/GPG key for the backup archive itself.

- Keep the recovery key **separate** from the server (printed, in a safe, with a notary …).
- If both the master password **and** the recovery key are lost, the vault contents cannot be recovered. This is by design.
- The `vault` row in the "System" table must be part of the backup. It lives in the Baserow database and is therefore included automatically.

## What needs to be backed up

| What | Where | How |
|---|---|---|
| Baserow database | Container `baserow-db` | `pg_dump` (while running) |
| Uploads (avatars, logos) | Baserow data directory `/baserow/data` | tar (via the container, volume name does not matter) |
| Baserow configuration incl. `SECRET_KEY` | `infrastructure/baserow/.env` | Copy the file |
| Dashboard configuration | `.env` in the project directory | Copy the file |

## Backup – automated with the script

The scripts belong **in the directory of your Baserow Compose file** (e.g. `/opt/baserow`); they run `docker compose` in their own directory:

```bash
cp /opt/family-account-manager/infrastructure/baserow/{backup,restore}.sh /opt/baserow/
cd /opt/baserow
age-keygen -o ~/age-key.txt                          # once – keep the file safe (offline)!
BACKUP_AGE_RECIPIENT=$(grep -o 'age1[0-9a-z]*' ~/age-key.txt) ./backup.sh
```

- Without `BACKUP_AGE_RECIPIENT`/`BACKUP_GPG_RECIPIENT` the script aborts (backups contain passwords and the `SECRET_KEY`). Unencrypted backups only with `ALLOW_PLAINTEXT=1`.
- Backed up: Postgres dump, `/baserow/data`, `.env` and the Compose file.
- Different names: `PGUSER`, `PGDATABASE` (default `baserow`), `DB_SERVICE` (`db`), `APP_SERVICE` (`baserow`).
- More options: `BACKUP_DIR` (default `./backups`), `KEEP_DAYS` (default 14).

Daily via cron:

```cron
15 3 * * * cd /opt/family-account-manager/infrastructure/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
```

Also back up the dashboard's `.env`:

```bash
cp /opt/family-account-manager/.env /mnt/nas/backups/dashboard.env && chmod 600 /mnt/nas/backups/dashboard.env
```

## Backup – manually (individual commands)

```bash
cd /opt/family-account-manager/infrastructure/baserow
# Database
docker compose exec -T db pg_dump -U baserow -d baserow -Fc > baserow_$(date +%F).dump
# Baserow data (via the container – volume name does not matter)
docker run --rm --volumes-from "$(docker compose ps -q baserow)" -v "$PWD":/out alpine tar czf /out/baserow_data_$(date +%F).tar.gz -C /baserow/data .
# Configuration
cp .env baserow_$(date +%F).env
```

Alternatively, fully consistent with Baserow stopped (all volumes):

```bash
docker compose stop
docker run --rm -v baserow_pg_data:/pg:ro -v baserow_baserow_data:/data:ro -v "$PWD":/out alpine \
  tar czf /out/baserow_volumes_$(date +%F).tar.gz /pg /data
docker compose start
```

## Restore

```bash
cd /opt/family-account-manager/infrastructure/baserow
AGE_IDENTITY=~/age-key.txt ./restore.sh backups/baserow_2026-12-20_031500.tar.age     # or .gpg / .tar
```

The script decrypts the archive, stops Baserow, restores the database and data, and starts Baserow again. If the `SECRET_KEY` differs, it asks whether to use the value from the backup. If `.env` or the Compose file is missing, it uses the ones from the backup.

Manually:

```bash
docker compose stop baserow
docker compose exec -T db psql -U baserow -d postgres -c "DROP DATABASE baserow WITH (FORCE);" -c "CREATE DATABASE baserow OWNER baserow;"
docker compose exec -T db pg_restore -U baserow -d baserow --no-owner < baserow_XXXX.dump
docker run --rm --volumes-from "$(docker compose ps -aq baserow)" -v "$PWD":/in alpine sh -c 'find /baserow/data -mindepth 1 -delete && tar xzf /in/baserow_data_XXXX.tar.gz -C /baserow/data'
docker compose up -d
```

**Test your restore:** try it at least once, e.g. on a test VM. An untested backup is not a backup.

## Updates

### Update the dashboard

```bash
cd /opt/family-account-manager
git pull                 # compose file/docs (optional)
docker compose pull      # new image from ghcr.io
docker compose up -d
docker image prune -f
```

If the schema has changed, add the missing fields:

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --no-token
```

The dashboard is independent of Baserow. Updating one does not require restarting the other.

### Update Baserow

1. Read the release notes: <https://gitlab.com/baserow/baserow/-/releases> or <https://baserow.io/blog/category/release>
2. Create a backup: `./backup.sh`
3. Raise the version in `infrastructure/baserow/.env`: `BASEROW_VERSION=…`
4. Roll out:

```bash
cd /opt/family-account-manager/infrastructure/baserow
docker compose pull && docker compose up -d
docker compose logs -f baserow     # migrations run automatically → "Baserow is now available"
```

5. Check the connection and the schema check under *Settings* in the dashboard.

**Postgres major upgrade** (e.g. 16 → 17): do not just change the image tag. Create a dump, create a new `pg_data` volume, then restore the dump.

## Full server migration

**Old server:**

```bash
cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh
scp backups/baserow_*.tar.age /opt/family-account-manager/.env ~/age-key.txt new-server:/tmp/
```

**New server:**

```bash
curl -fsSL https://get.docker.com | sudo sh && sudo apt install -y age
docker network create baserow-shared
mkdir -p /opt/baserow && cp restore.sh /opt/baserow/ && cd /opt/baserow
AGE_IDENTITY=/tmp/age-key.txt ./restore.sh /tmp/baserow_<date>.tar.age   # takes the Compose file + .env from the backup
# Dashboard: copy the project to /opt/family-account-manager
cd /opt/family-account-manager && cp /tmp/.env .env && chmod 600 .env
docker compose pull && docker compose up -d
shred -u /tmp/age-key.txt /tmp/.env
```

Afterwards, point DNS/the reverse proxy to the new server. `BASEROW_PUBLIC_URL` stays the same if the domain stays the same. Check the settings in the dashboard.

## Day-to-day maintenance

- **Logs:** `docker compose logs --tail=100 dashboard`. The dashboard does not log account contents, only status and error codes.
- **Disk space:** `docker system df`, old images: `docker image prune`
- **Change the password:** `docker compose run --rm -it dashboard node scripts/hash-password.mjs`, replace the hash in `.env`, `docker compose up -d`. All sessions become invalid.
- **Rotate the token:** create a new database token in Baserow, add it to `.env`, `docker compose up -d`, then delete the old token.
- **Trash:** deleted rows stay in the Baserow trash for 72 h by default and can be restored from there.
