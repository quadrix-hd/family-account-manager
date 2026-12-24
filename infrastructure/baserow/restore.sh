#!/usr/bin/env bash
# Restores an archive created with backup.sh (run in the directory of the Baserow compose file).
#   ./restore.sh backups/baserow_2026-12-20_031500.tar.age    (or .gpg / .tar)
# WARNING: overwrites the current Baserow database and the Baserow data directory.
# Options: PGUSER/PGDATABASE (default baserow), DB_SERVICE (db), APP_SERVICE (baserow), AGE_IDENTITY (key file)
set -euo pipefail
cd "$(dirname "$0")"
FILE="${1:?Specify the path to the backup archive}"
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
[[ -f "$WORK/baserow.dump" && -f "$WORK/baserow_data.tar.gz" ]] || { echo "ERROR: archive incomplete." >&2; exit 1; }
ENV_BAK="$WORK/config_.env"; [[ -f "$ENV_BAK" ]] || ENV_BAK="$WORK/baserow.env"   # older format

read -r -p "Current Baserow data will be overwritten. Continue? [yes/NO] " ok
[[ "$ok" == "yes" || "$ok" == "ja" ]] || { echo "Aborted."; exit 1; }

if [[ ! -f docker-compose.yml && ! -f compose.yml && -f "$WORK/config_docker-compose.yml" ]]; then
  echo "No compose file present – using the one from the backup."
  cp "$WORK/config_docker-compose.yml" docker-compose.yml
fi
if [[ -f "$ENV_BAK" ]]; then
  if [[ ! -f .env ]]; then
    echo "No .env present – using the one from the backup."
    cp "$ENV_BAK" .env && chmod 600 .env
  elif grep -q '^SECRET_KEY=' "$ENV_BAK" && ! diff -q <(grep '^SECRET_KEY=' .env || true) <(grep '^SECRET_KEY=' "$ENV_BAK") >/dev/null; then
    echo "WARNING: SECRET_KEY in .env differs from the backup. Baserow will then be unable to decrypt stored secrets."
    read -r -p "Use the SECRET_KEY from the backup? [yes/NO] " k
    if [[ "$k" == "yes" || "$k" == "ja" ]]; then sed -i "s|^SECRET_KEY=.*|$(grep '^SECRET_KEY=' "$ENV_BAK")|" .env; fi
  fi
fi

echo "Stopping Baserow …"
docker compose stop "$APP_SERVICE" || true
docker compose up -d "$DB_SERVICE" redis
until docker compose exec -T "$DB_SERVICE" pg_isready -U "$PGUSER" -d postgres >/dev/null 2>&1; do sleep 1; done

echo "Restoring database …"
docker compose exec -T "$DB_SERVICE" psql -U "$PGUSER" -d postgres -c "DROP DATABASE IF EXISTS \"$PGDATABASE\" WITH (FORCE);" -c "CREATE DATABASE \"$PGDATABASE\" OWNER \"$PGUSER\";"
# pg_restore exits with 1 on harmless warnings – do not abort, but show it
docker compose exec -T "$DB_SERVICE" pg_restore -U "$PGUSER" -d "$PGDATABASE" --no-owner < "$WORK/baserow.dump" || echo "Note: pg_restore reported warnings (usually harmless) – please check the output."

echo "Restoring Baserow data …"
docker compose up --no-start "$APP_SERVICE"
APP_CID="$(docker compose ps -aq "$APP_SERVICE")"
docker run --rm --volumes-from "$APP_CID" -v "$WORK:/in:ro" alpine \
  sh -c 'find /baserow/data -mindepth 1 -delete && tar xzf /in/baserow_data.tar.gz -C /baserow/data'

docker compose up -d
echo "Restore complete. Logs: docker compose logs -f $APP_SERVICE"
echo 'Tip: in the dashboard go to Settings -> "Clear cache & reload".'
