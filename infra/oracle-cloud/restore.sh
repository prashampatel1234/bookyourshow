#!/usr/bin/env bash
# Restore from backup.sh output. Stops the API first so nothing writes meanwhile.
#   restore.sh ~/backups/postgres-<stamp>.dump ~/backups/mongo-<stamp>.archive.gz
set -euo pipefail
PG="${1:?postgres dump}"; MONGO="${2:?mongo archive}"
APP_DIR="$HOME/bookyourshow"
set -a; . "$APP_DIR/.env.prod"; set +a
read -r -p "This REPLACES the live databases with $PG and $MONGO. Type 'restore' to continue: " ok
[ "$ok" = "restore" ] || exit 1
cd "$APP_DIR"
docker compose -f docker-compose.prod.yml --env-file .env.prod stop api notification
docker exec -i bys-postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists < "$PG"
docker exec -i bys-mongodb mongorestore --quiet --archive --gzip --drop \
  --username "$MONGO_USER" --password "$MONGO_PASSWORD" --authenticationDatabase admin < "$MONGO"
docker compose -f docker-compose.prod.yml --env-file .env.prod start api notification
echo "✅ Restored"
