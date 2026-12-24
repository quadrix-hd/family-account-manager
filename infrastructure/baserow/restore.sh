#!/usr/bin/env bash
# Restore eines mit backup.sh erstellten Archivs (im Verzeichnis der Baserow-Compose-Datei ausführen).
#   ./restore.sh backups/baserow_2026-12-20_031500.tar.age    (bzw. .gpg / .tar)
# ACHTUNG: überschreibt die aktuelle Baserow-Datenbank und das Baserow-Datenverzeichnis.
# Optionen: PGUSER/PGDATABASE (Default baserow), DB_SERVICE (db), APP_SERVICE (baserow), AGE_IDENTITY (Schlüsseldatei)
set -euo pipefail
cd "$(dirname "$0")"
FILE="${1:?Pfad zum Backup-Archiv angeben}"
PGUSER="${PGUSER:-baserow}"
PGDATABASE="${PGDATABASE:-baserow}"
DB_SERVICE="${DB_SERVICE:-db}"
APP_SERVICE="${APP_SERVICE:-baserow}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
umask 077

case "$FILE" in
  *.gpg) gpg --batch -o "$WORK/backup.tar" -d "$FILE" ;;
  *.age) age -d -o "$WORK/backup.tar" ${AGE_IDENTITY:+-i "$AGE_IDENTITY"} "$FILE" ;;
  *)     cp "$FILE" "$WORK/backup.tar" ;;
esac
tar xf "$WORK/backup.tar" -C "$WORK"
[[ -f "$WORK/baserow.dump" && -f "$WORK/baserow_data.tar.gz" ]] || { echo "FEHLER: Archiv unvollständig." >&2; exit 1; }
ENV_BAK="$WORK/config_.env"; [[ -f "$ENV_BAK" ]] || ENV_BAK="$WORK/baserow.env"   # älteres Format

read -r -p "Aktuelle Baserow-Daten werden überschrieben. Fortfahren? [ja/NEIN] " ok
[[ "$ok" == "ja" ]] || { echo "Abgebrochen."; exit 1; }

if [[ ! -f docker-compose.yml && ! -f compose.yml && -f "$WORK/config_docker-compose.yml" ]]; then
  echo "Keine Compose-Datei vorhanden – übernehme die aus dem Backup."
  cp "$WORK/config_docker-compose.yml" docker-compose.yml
fi
if [[ -f "$ENV_BAK" ]]; then
  if [[ ! -f .env ]]; then
    echo "Keine .env vorhanden – übernehme die aus dem Backup."
    cp "$ENV_BAK" .env && chmod 600 .env
  elif grep -q '^SECRET_KEY=' "$ENV_BAK" && ! diff -q <(grep '^SECRET_KEY=' .env || true) <(grep '^SECRET_KEY=' "$ENV_BAK") >/dev/null; then
    echo "WARNUNG: SECRET_KEY in .env weicht vom Backup ab. Baserow kann gespeicherte Geheimnisse dann nicht entschlüsseln."
    read -r -p "SECRET_KEY aus dem Backup übernehmen? [ja/NEIN] " k
    if [[ "$k" == "ja" ]]; then sed -i "s|^SECRET_KEY=.*|$(grep '^SECRET_KEY=' "$ENV_BAK")|" .env; fi
  fi
fi

echo "Stoppe Baserow …"
docker compose stop "$APP_SERVICE" || true
docker compose up -d "$DB_SERVICE" redis
until docker compose exec -T "$DB_SERVICE" pg_isready -U "$PGUSER" -d postgres >/dev/null 2>&1; do sleep 1; done

echo "Spiele Datenbank ein …"
docker compose exec -T "$DB_SERVICE" psql -U "$PGUSER" -d postgres -c "DROP DATABASE IF EXISTS \"$PGDATABASE\" WITH (FORCE);" -c "CREATE DATABASE \"$PGDATABASE\" OWNER \"$PGUSER\";"
# pg_restore meldet bei harmlosen Warnungen Exit 1 – nicht abbrechen, aber anzeigen
docker compose exec -T "$DB_SERVICE" pg_restore -U "$PGUSER" -d "$PGDATABASE" --no-owner < "$WORK/baserow.dump" || echo "Hinweis: pg_restore meldete Warnungen (meist unkritisch) – bitte Ausgabe prüfen."

echo "Stelle Baserow-Daten wieder her …"
docker compose up --no-start "$APP_SERVICE"
APP_CID="$(docker compose ps -aq "$APP_SERVICE")"
docker run --rm --volumes-from "$APP_CID" -v "$WORK:/in:ro" alpine \
  sh -c 'find /baserow/data -mindepth 1 -delete && tar xzf /in/baserow_data.tar.gz -C /baserow/data'

docker compose up -d
echo "Restore abgeschlossen. Logs: docker compose logs -f $APP_SERVICE"
echo 'Tipp: Im Dashboard Einstellungen -> "Cache leeren & neu laden".'
