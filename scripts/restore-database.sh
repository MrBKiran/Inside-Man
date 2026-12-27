#!/bin/sh
# Replaces everything in the database at $DB with a backup. Runs inside the postgres image:
# see "Restoring" in docs/DEPLOYMENT.md.
set -eu
dump=${1:-/backups/neon.dump}
test -f "$dump" || { echo "No backup file at $dump" >&2; exit 1; }
# The whole script is written out first, so a damaged backup stops before anything is dropped.
sql=$(mktemp)
echo 'SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;' > "$sql"
pg_restore --no-owner --no-privileges -f - "$dump" >> "$sql"
psql -d "$DB" -q -v ON_ERROR_STOP=1 --single-transaction -f "$sql" > /dev/null
echo "Restored from $dump"
