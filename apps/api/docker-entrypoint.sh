#!/bin/sh
# Apply pending database migrations before starting. Safe to run on every
# start: `migrate deploy` only applies migrations that have not run yet and
# never resets data.
set -e
npx prisma migrate deploy
exec "$@"
