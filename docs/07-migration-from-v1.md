# 07 – Migration from v1 (Baserow)

v2 replaces Baserow with its own encrypted store. The migration copies everything from your v1 Baserow database into v2
**while v1 keeps running unchanged** – you can try it as often as you like and switch over when you are happy.

| Migrated | Not migrated |
|---|---|
| Accounts (incl. archived), people with avatars, providers with logos, categories | Active share links – create new ones in v2 |
| Vault (meta + all encrypted account secrets) – opens with your **existing master password and recovery key** | The v1 login (`ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`) – you create a new admin in the wizard |
| Original row IDs (required for the vault) | v1 settings from `.env` (`APP_NAME`, `PUBLIC_URL`, `APP_LOCALE`, `COMPLETENESS_IGNORE`) – set them in the wizard/settings |

## 1. Prepare v1

1. Update v1 to the last version **1.3.2** (it pins the v1 image to `:1.3`) (see the [v1 update guide](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/06-updating.md)).
2. **Pin the v1 image**, because `:latest` now points to v2. In the v1 `.env`:

   ```env
   DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3
   ```

3. Create a Baserow backup (`backup.sh`, see the v1 docs) – just in case.
4. Note down from the v1 `.env`:

   ```bash
   grep -E '^BASEROW_(URL|API_TOKEN|SCHEMA_LANG|.*_TABLE_ID)=' /opt/family-account-manager/.env
   ```

   You need `BASEROW_API_TOKEN`, the table IDs for accounts, persons, categories, providers and system (vault), and `BASEROW_SCHEMA_LANG` (`de` or `en`).

Keep Baserow running until the migration is complete.

## 2. Install v2 next to v1

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

The installer recognizes the v1 directory and suggests `/opt/family-account-manager-v2`. If v1 occupies port 3000, it suggests the next free port (e.g. `3001`).

## 3. Make Baserow reachable from the v2 container

The v2 server fetches the data from the Baserow REST API, so **the container** needs to reach Baserow. Choose one:

**a) Shared Docker network (same host, recommended).** v1 uses the network `baserow-shared`, where Baserow is reachable as `http://baserow`.
Start v2 temporarily with the migration override:

```bash
cd /opt/family-account-manager-v2
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.migrate.yml
sudo docker compose -f docker-compose.yml -f docker-compose.migrate.yml up -d
```

Baserow URL for the wizard: `http://baserow`

**b) Via a URL.** If Baserow runs on another host or has a domain: e.g. `https://baserow.example.com` or `http://192.168.1.20:8080`.
Note that `http://127.0.0.1:8080` does **not** work – inside the container, `127.0.0.1` is the container itself.
If Baserow is behind an SSO, the API path `/api/*` must be reachable with the token.

Images (avatars/logos) are downloaded from Baserow's media URLs. If they are missing after the migration, check that Baserow's
`BASEROW_PUBLIC_URL` is reachable from the v2 container as well.

## 4. Run the migration in the setup wizard

Open the setup link printed by the installer and choose **"Migrate from v1"**:

| Field | Value |
|---|---|
| Baserow URL | `http://baserow` (option a) or your URL (option b) |
| Token | `BASEROW_API_TOKEN` from the v1 `.env` |
| Table IDs | `BASEROW_ACCOUNTS_TABLE_ID`, `…_PERSONS_…`, `…_CATEGORIES_…`, `…_PROVIDERS_…`, `…_SYSTEM_…` |
| Schema language | `BASEROW_SCHEMA_LANG` (`de` for installations created before 1.3 or without `--lang en`) |

Then create the new admin account and finish the wizard. The wizard shows how many accounts, people, categories, providers and images were imported and whether the vault was found.

Already finished the setup? *Settings → Migration* offers the same import, as long as no accounts exist yet (or explicitly with *replace existing data*).

## 5. Check

- Spot-check accounts, people, providers, categories and images.
- **Unlock the vault** with your existing master password and open a few stored passwords and 2FA codes.
- Set the public URL, language and completeness rules in *Settings → General*.
- Enable two-factor login under *Settings → Security*.
- Create a first **backup** ([03](03-backup-restore.md)).

## 6. Switch over

1. Back to the normal stack (without the Baserow network):

   ```bash
   cd /opt/family-account-manager-v2
   sudo docker compose up -d --remove-orphans
   ```

2. Point your reverse proxy to the v2 port (and update SSO bypass rules: `/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config` – see [04](04-reverse-proxy.md)).
3. Re-create share links you still need.
4. Stop v1 and Baserow:

   ```bash
   cd /opt/family-account-manager && sudo docker compose down
   cd /opt/baserow && sudo docker compose down        # wherever your Baserow Compose file lives
   ```

5. Keep the last Baserow backup for a while, then delete v1, Baserow and their volumes.

If you want v2 in the old directory: stop both, move `/opt/family-account-manager` away, rename `/opt/family-account-manager-v2` to `/opt/family-account-manager`, `docker compose up -d`.

## Troubleshooting

| Symptom | Cause / solution |
|---|---|
| Connection refused / timeout | Baserow not reachable from the container – check the URL (no `127.0.0.1`), the network (`docker network inspect baserow-shared`) |
| `400 Bad Request` from Baserow | Baserow rejects the host name – add it to `BASEROW_EXTRA_ALLOWED_HOSTS` in Baserow |
| 401 | Wrong or deleted token |
| 404 | Wrong table ID |
| Fields missing / empty | Wrong schema language – try the other one |
| Vault does not open | The system table ID was missing, so the vault meta was not imported – run the migration again with *replace existing data* |
