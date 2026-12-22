#!/usr/bin/env bash
# Restore eines mit backup.sh erstellten Archivs.
#   ./restore.sh backups/baserow_2026-12-20_031500.tar[.gpg|.age]
# ACHTUNG: überschreibt die aktuelle Baserow-Datenbank und das Daten-Volume.
set -euo pipefail
cd "$(dirname "$0")"
FILE="${1:?Pfad zum Backup-Archiv angeben}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

case "$FILE" in
  *.gpg) gpg --batch -o "$WORK/backup.tar" -d "$FILE" ;;
  *.age) age -d -o "$WORK/backup.tar" ${AGE_IDENTITY:+-i "$AGE_IDENTITY"} "$FILE" ;;
  *)     cp "$FILE" "$WORK/backup.tar" ;;
esac
tar xf "$WORK/backup.tar" -C "$WORK"

read -r -p "Aktuelle Baserow-Daten werden überschrieben. Fortfahren? [ja/NEIN] " ok
[[ "$ok" == "ja" ]] || { echo "Abgebrochen."; exit 1; }

if [[ ! -f .env ]]; then
  echo "Keine .env vorhanden – übernehme die aus dem Backup."
  cp "$WORK/baserow.env" .env && chmod 600 .env
elif ! diff -q <(grep ^SECRET_KEY= .env) <(grep ^SECRET_KEY= "$WORK/baserow.env") >/dev/null; then
  echo "WARNUNG: SECRET_KEY in .env weicht vom Backup ab. Für einen sauberen Restore den alten Wert verwenden:"
  grep ^SECRET_KEY= "$WORK/baserow.env"
fi

PROJECT="$(docker compose config --format json 2>/dev/null | sed -n 's/.*"name": *"\([^"]*\)".*/\1/p' | head -1)"
PROJECT="${PROJECT:-baserow}"

echo "Stoppe Baserow …"
docker compose stop baserow
docker compose up -d db redis
until docker compose exec -T db pg_isready -U baserow -d baserow >/dev/null 2>&1; do sleep 1; done

echo "Spiele Datenbank ein …"
docker compose exec -T db psql -U baserow -d postgres -c "DROP DATABASE IF EXISTS baserow WITH (FORCE);" -c "CREATE DATABASE baserow OWNER baserow;"
docker compose exec -T db pg_restore -U baserow -d baserow --no-owner < "$WORK/baserow.dump"

echo "Stelle Daten-Volume wieder her …"
docker run --rm -v "${PROJECT}_baserow_data:/data" -v "$WORK:/in:ro" alpine \
  sh -c 'find /data -mindepth 1 -delete && tar xzf /in/baserow_data.tar.gz -C /data'

docker compose up -d
echo "Restore abgeschlossen. Logs: docker compose logs -f baserow"
