#!/usr/bin/env bash
# Baserow-Backup: Postgres-Dump (im laufenden Betrieb) + Baserow-Datenverzeichnis (Uploads) + Konfiguration.
#
# Ins Verzeichnis der Baserow-Compose-Datei kopieren (z. B. /opt/baserow) und dort ausführen:
#   BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # verschlüsselt mit age (empfohlen)
#   BACKUP_GPG_RECIPIENT=du@example.com ./backup.sh   # verschlüsselt mit GPG
#   ALLOW_PLAINTEXT=1 ./backup.sh                     # unverschlüsselt (nur wenn du weißt, was du tust)
#
# Optionen: BACKUP_DIR (Default ./backups), KEEP_DAYS (Default 14),
#           PGUSER/PGDATABASE (Default baserow), DB_SERVICE (db), APP_SERVICE (baserow)
# Cron (täglich 03:15):  15 3 * * * cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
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
  echo "FEHLER: Kein Empfänger für die Verschlüsselung gesetzt (BACKUP_AGE_RECIPIENT oder BACKUP_GPG_RECIPIENT)." >&2
  echo "Das Backup enthält Datenbank-Passwörter und den SECRET_KEY. Unverschlüsselt nur mit ALLOW_PLAINTEXT=1." >&2
  exit 1
fi

APP_CID="$(docker compose ps -aq "$APP_SERVICE")"
[[ -n "$APP_CID" ]] || { echo "FEHLER: Container für Service '$APP_SERVICE' nicht gefunden (richtiges Verzeichnis?)." >&2; exit 1; }
mkdir -p "$BACKUP_DIR"

echo "[$(date -Is)] Postgres-Dump ($PGUSER/$PGDATABASE) …"
docker compose exec -T "$DB_SERVICE" pg_dump -U "$PGUSER" -d "$PGDATABASE" -Fc > "$WORK/baserow.dump"
[[ -s "$WORK/baserow.dump" ]] || { echo "FEHLER: Dump ist leer." >&2; exit 1; }

echo "[$(date -Is)] Baserow-Daten (/baserow/data) …"
# --volumes-from: nimmt genau das Volume/Bind-Mount des Containers – egal wie es heißt
docker run --rm --volumes-from "$APP_CID" -v "$WORK:/out" alpine tar czf /out/baserow_data.tar.gz -C /baserow/data .

# Konfiguration mitsichern (falls vorhanden)
for f in .env docker-compose.yml compose.yml docker-compose.yaml; do [[ -f "$f" ]] && cp "$f" "$WORK/config_$f"; done

FILES=(baserow.dump baserow_data.tar.gz)
for f in "$WORK"/config_*; do [[ -e "$f" ]] && FILES+=("$(basename "$f")"); done
tar cf "$WORK/backup.tar" -C "$WORK" "${FILES[@]}"
BASE="$BACKUP_DIR/baserow_${STAMP}.tar"

# Verschlüsseln im Temp-Verzeichnis → erst das fertige Ergebnis landet im Ziel
if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  age -r "$BACKUP_AGE_RECIPIENT" -o "$WORK/out" "$WORK/backup.tar"
  OUT="$BASE.age"
elif [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --trust-model always -r "$BACKUP_GPG_RECIPIENT" -o "$WORK/out" -e "$WORK/backup.tar"
  OUT="$BASE.gpg"
else
  echo "WARNUNG: Backup wird UNVERSCHLÜSSELT gespeichert (ALLOW_PLAINTEXT=1)."
  cp "$WORK/backup.tar" "$WORK/out"
  OUT="$BASE"
fi
mv "$WORK/out" "$OUT"
chmod 600 "$OUT"
echo "[$(date -Is)] Fertig: $OUT ($(du -h "$OUT" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'baserow_*.tar*' -mtime +"$KEEP_DAYS" -print -delete || true
