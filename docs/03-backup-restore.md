# 03 – Backup & restore

## What needs to be backed up

| What | Where | Notes |
|---|---|---|
| Data | `data/` | `store.fam` (all records, settings, users, audit log), `media/` (avatars, logos), `snapshots/`. Everything is encrypted with `FAM_SECRET_KEY` |
| Encryption key | `.env` → `FAM_SECRET_KEY` | Required to decrypt `data/`. **Store it separately** |
| Vault master password / recovery key | in your head / on paper | Required to decrypt the vault contents (passwords, 2FA secrets, secret notes). Not stored anywhere on the server |

Rule of thumb: **data and key never in the same place.** Whoever has both can read all metadata (accounts, email addresses, people).
The vault contents stay protected by your master password either way.

## Method 1 – encrypted backup in the app (recommended)

*Settings → Backup → Export* asks for a passphrase (at least 12 characters) and downloads `fam-backup-YYYYMMDD.fambak`.

- Contains the complete store (records, settings, vault data, users, audit log) and all images – **no sessions**.
- Encrypted with AES-256-GCM, key derived from your passphrase with PBKDF2-SHA256 (600 000 iterations).
- Independent of `FAM_SECRET_KEY` – it can be restored on any installation, e.g. after a lost server or when changing the key.
- Each export is recorded in the audit log.

Store the file wherever you like (NAS, cloud, USB drive) and the passphrase in your password manager.

### Restore

1. *Settings → Backup → Restore*, choose the `.fambak` file, enter the passphrase.
2. By default your **current users and sessions are kept** and everything else is replaced. Enable *include users* to also restore the users (and their passwords/2FA) from the backup.

To be safe, export a backup of the current state first.

**After a total loss:** install fresh ([01](01-installation.md)), finish the setup wizard with a temporary admin, then restore the backup with *include users*.
Your vault opens with the old master password.

## Method 2 – back up the data directory

Copy `data/` while the container is stopped (or rely on the atomic writes – the store file is always replaced in one step):

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo tar -czf /backup/fam-data-$(date +%F).tar.gz data
sudo docker compose start
```

Back up `.env` **to a different location** (or keep just the key in your password manager):

```bash
sudo grep FAM_SECRET_KEY /opt/family-account-manager/.env
```

Daily cron job example (`/etc/cron.d/fam-backup`):

```cron
30 3 * * * root tar -czf /backup/fam-data-$(date +\%F).tar.gz -C /opt/family-account-manager data && find /backup -name 'fam-data-*.tar.gz' -mtime +30 -delete
```

Tools like restic, Borg or Proxmox Backup Server work just as well – `data/` contains nothing but encrypted files.

### Restore

```bash
cd /opt/family-account-manager
sudo docker compose down
sudo rm -rf data && sudo tar -xzf /backup/fam-data-2026-12-31.tar.gz
sudo chown -R 65532:65532 data
# .env must contain the same FAM_SECRET_KEY as when the backup was taken
sudo docker compose up -d
```

## Automatic snapshots

Before the first write of every hour, the app copies the current store to `data/snapshots/store-YYYYMMDD-HH.fam` and keeps the newest 48.
They protect against mistakes ("I just deleted the wrong accounts"), not against losing the server – they live in the same directory.

Rolling back to a snapshot:

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo cp data/store.fam data/store.fam.before-rollback
sudo cp data/snapshots/store-20261231-14.fam data/store.fam
sudo docker compose start
```

Snapshots do not contain images; images referenced by an old snapshot may already have been deleted.

## Moving to a new server

1. Old server: `sudo docker compose stop`, copy `data/` and `.env` to the new server (e.g. `rsync -a`).
2. New server: install Docker, put both into the install directory (`/opt/family-account-manager`), download `docker-compose.yml`, `sudo chown -R 65532:65532 data`, `sudo docker compose up -d`.

Alternatively: export an in-app backup, install fresh on the new server and restore it.
