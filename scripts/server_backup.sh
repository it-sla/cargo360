#!/bin/sh
# Nightly database backup on the office server; keeps 30 days in ~/cargo360-backups.
set -eu
cd "$(dirname "$0")/.."
out="$HOME/cargo360-backups"
mkdir -p "$out" && chmod 700 "$out"
f="$out/$(date +%Y%m%d-%H%M%S).dump"
umask 077
docker compose exec -T db pg_dump -U cargo360 -Fc cargo360 > "$f.part"
docker compose exec -T db pg_restore -l < "$f.part" > /dev/null # readable, or stop here
mv "$f.part" "$f"
find "$out" -name '*.dump' -mtime +30 -delete
echo "$(date) ok $f"
