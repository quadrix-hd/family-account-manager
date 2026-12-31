# 06 – Updating

Images for `linux/amd64` and `linux/arm64` are published to `ghcr.io/quadrix-hd/family-account-manager` on every release.

## Update

```bash
cd /opt/family-account-manager
sudo docker compose pull
sudo docker compose up -d
```

Or run the installer again – it detects the installation, refreshes `docker-compose.yml` (keeping a `.bak` copy) and updates:

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Data format changes are migrated automatically on start (the store carries a `schemaVersion`). The hourly snapshots
in `data/snapshots/` and an in-app backup before larger updates give you a way back.

## Image tags

| Tag | Meaning |
|---|---|
| `latest` | Newest release (default) |
| `2` | Newest 2.x release |
| `2.0` | Newest 2.0.x release (bug fixes only) |
| `2.0.0` | Exactly this version |
| `sha-<commit>` | A specific build from `main` |

Pin a tag in `.env` for controlled updates:

```env
FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:2.0
```

## Rolling back

```bash
cd /opt/family-account-manager
sudo docker compose down
sudo cp -a data data.before-rollback
# FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:<previous version> in .env
sudo docker compose up -d
```

If the newer version has already migrated the store to a newer schema, an older version may not be able to open it. Restore the last snapshot from before the update
([03](03-backup-restore.md#automatic-snapshots)) or your in-app backup.

## Automatic updates

Tools like [Watchtower](https://containrrr.dev/watchtower/) or [diun](https://crazymax.dev/diun/) (notification only) work with the image.
For a password manager-like app we recommend notifications plus manual updates, or pinning a minor tag (`2.0`) for automatic bug-fix updates.

## Version notes

### 1.x → 2.0

A rewrite without Baserow – not an in-place update. Install v2 next to v1 and migrate: [07 – Migration from v1](07-migration-from-v1.md).

> [!WARNING]
> v1 installations that use `:latest` must pin the v1 image **before** the next `docker compose pull`, otherwise they get v2 with an incompatible configuration:
> `DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3` in the v1 `.env`.

Notes for older v1 versions are in the [`v1` branch](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/06-updating.md).
