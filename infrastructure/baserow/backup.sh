#!/usr/bin/env bash
# Baserow backup: Postgres dump (online) + Baserow data directory (uploads) + configuration.
#
# Copy into the directory of the Baserow compose file (e.g. /opt/baserow) and run it there:
#   BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # encrypted with age (recommended)
#   BACKUP_GPG_RECIPIENT=you@example.com ./backup.sh  # encrypted with GPG
#   ALLOW_PLAINTEXT=1 ./backup.sh                     # unencrypted (only if you know what you are doing)
#
# Options: BACKUP_DIR (default ./backups), KEEP_DAYS (default 14),
#          PGUSER/PGDATABASE (default baserow), DB_SERVICE (db), APP_SERVICE (baserow)
# Cron (daily at 03:15):  15 3 * * * cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
PGUSER="${PGUSER:-baserow}"
PGDATABASE="${PGDATABASE:-baserow}"
DB_SERVICE="${DB_SERVICE:-db}"
APP_SERVICE="${APP_SERVICE:-baserow}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
umask 077

if [[ -z "${BACKUP_AGE_RECIPIENT:-}" && -z "${BACKUP_GPG_RECIPIENT:-}" && "${ALLOW_PLAINTEXT:-0}" != "1" ]]; then
  echo "ERROR: no encryption recipient set (BACKUP_AGE_RECIPIENT or BACKUP_GPG_RECIPIENT)." >&2
  echo "The backup contains database passwords and the SECRET_KEY. Unencrypted only with ALLOW_PLAINTEXT=1." >&2
  exit 1
fi

APP_CID="$(docker compose ps -aq "$APP_SERVICE")"
[[ -n "$APP_CID" ]] || { echo "ERROR: container for service '$APP_SERVICE' not found (wrong directory?)." >&2; exit 1; }
mkdir -p "$BACKUP_DIR"

echo "[$(date -Is)] Postgres dump ($PGUSER/$PGDATABASE) …"
docker compose exec -T "$DB_SERVICE" pg_dump -U "$PGUSER" -d "$PGDATABASE" -Fc > "$WORK/baserow.dump"
[[ -s "$WORK/baserow.dump" ]] || { echo "ERROR: dump is empty." >&2; exit 1; }

echo "[$(date -Is)] Baserow data (/baserow/data) …"
# --volumes-from: uses exactly the volume/bind mount of the container – whatever it is called
docker run --rm --volumes-from "$APP_CID" -v "$WORK:/out" alpine tar czf /out/baserow_data.tar.gz -C /baserow/data .

# Back up the configuration as well (if present)
for f in .env docker-compose.yml compose.yml docker-compose.yaml; do [[ -f "$f" ]] && cp "$f" "$WORK/config_$f"; done

FILES=(baserow.dump baserow_data.tar.gz)
for f in "$WORK"/config_*; do [[ -e "$f" ]] && FILES+=("$(basename "$f")"); done
tar cf "$WORK/backup.tar" -C "$WORK" "${FILES[@]}"
BASE="$BACKUP_DIR/baserow_${STAMP}.tar"

# Encrypt in the temp directory → only the finished result ends up in the target
if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  age -r "$BACKUP_AGE_RECIPIENT" -o "$WORK/out" "$WORK/backup.tar"
  OUT="$BASE.age"
elif [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --trust-model always -r "$BACKUP_GPG_RECIPIENT" -o "$WORK/out" -e "$WORK/backup.tar"
  OUT="$BASE.gpg"
else
  echo "WARNING: backup is stored UNENCRYPTED (ALLOW_PLAINTEXT=1)."
  cp "$WORK/backup.tar" "$WORK/out"
  OUT="$BASE"
fi
mv "$WORK/out" "$OUT"
chmod 600 "$OUT"
echo "[$(date -Is)] Done: $OUT ($(du -h "$OUT" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'baserow_*.tar*' -mtime +"$KEEP_DAYS" -print -delete || true
