#!/usr/bin/env bash
# Nightly backup of Postgres (bookings, payments, users) and MongoDB (movies),
# kept on the VM for 7 days. Installed as a cron job by bootstrap.sh.
# Backups are NOT uploaded to GitHub: the repository is public and dumps
# contain user emails and password hashes. To copy them off the VM, use
# Oracle Object Storage (free 20 GB) or `scp`; see docs/DEPLOYMENT.md.
set -euo pipefail

APP_DIR="$HOME/bookyourshow"
DEST="$HOME/backups"
KEEP_DAYS=7
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DEST" && chmod 700 "$DEST"

set -a; . "$APP_DIR/.env.prod"; set +a

docker exec bys-postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom \
  > "$DEST/postgres-$STAMP.dump"
docker exec bys-mongodb mongodump --quiet --archive --gzip \
  --username "$MONGO_USER" --password "$MONGO_PASSWORD" --authenticationDatabase admin --db "$MONGO_DB" \
  > "$DEST/mongo-$STAMP.archive.gz"
chmod 600 "$DEST"/*-"$STAMP".*

# Refuse to keep (and rotate in) an empty dump
for f in "$DEST/postgres-$STAMP.dump" "$DEST/mongo-$STAMP.archive.gz"; do
  [ -s "$f" ] || { echo "✖ $f is empty"; rm -f "$f"; exit 1; }
done

find "$DEST" -name 'postgres-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$DEST" -name 'mongo-*.archive.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -u +%FT%TZ) backup ok: $(du -ch "$DEST"/*-"$STAMP".* | tail -1 | cut -f1)"
