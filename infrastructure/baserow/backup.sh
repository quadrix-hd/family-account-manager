#!/usr/bin/env bash
# Baserow-Backup: Postgres-Dump (im laufenden Betrieb) + Daten-Volume (Uploads, .secret) + .env
# Optional verschlüsselt mit GPG (BACKUP_GPG_RECIPIENT) oder age (BACKUP_AGE_RECIPIENT).
#
#   ./backup.sh                      # nach ./backups
#   BACKUP_DIR=/mnt/nas/baserow ./backup.sh
#   KEEP_DAYS=30 ./backup.sh         # ältere Backups löschen
#
# Cron (täglich 03:15):  15 3 * * * cd /opt/family-account-manager/infrastructure/baserow && ./backup.sh >> backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
umask 077
mkdir -p "$BACKUP_DIR"

PROJECT="$(docker compose config --format json 2>/dev/null | sed -n 's/.*"name": *"\([^"]*\)".*/\1/p' | head -1)"
PROJECT="${PROJECT:-baserow}"

echo "[$(date -Is)] Postgres-Dump …"
docker compose exec -T db pg_dump -U baserow -d baserow -Fc > "$WORK/baserow.dump"

echo "[$(date -Is)] Daten-Volume (Uploads, .secret) …"
docker run --rm -v "${PROJECT}_baserow_data:/data:ro" -v "$WORK:/out" alpine \
  tar czf /out/baserow_data.tar.gz -C /data .

cp .env "$WORK/baserow.env"

ARCHIVE="$BACKUP_DIR/baserow_${STAMP}.tar"
tar cf "$ARCHIVE" -C "$WORK" baserow.dump baserow_data.tar.gz baserow.env

if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes -r "$BACKUP_GPG_RECIPIENT" -o "$ARCHIVE.gpg" -e "$ARCHIVE" && rm -f "$ARCHIVE"
  ARCHIVE="$ARCHIVE.gpg"
elif [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  age -r "$BACKUP_AGE_RECIPIENT" -o "$ARCHIVE.age" "$ARCHIVE" && rm -f "$ARCHIVE"
  ARCHIVE="$ARCHIVE.age"
else
  echo "WARNUNG: Backup ist unverschlüsselt (BACKUP_GPG_RECIPIENT oder BACKUP_AGE_RECIPIENT setzen)."
fi

chmod 600 "$ARCHIVE"
echo "[$(date -Is)] Fertig: $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'baserow_*.tar*' -mtime +"$KEEP_DAYS" -print -delete || true
