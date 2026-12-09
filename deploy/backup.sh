#!/usr/bin/env bash
# Back up the database and the storage volume. Run from anywhere; the script
# works inside the folder that holds compose.yaml and writes to ./backups.
# KEEP_DAYS (default 14) is how long older backups are kept.
set -euo pipefail
umask 077

cd "$(dirname "$0")"

keep_days="${KEEP_DAYS:-14}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump_name="db-${stamp}.dump"
tar_name="storage-${stamp}.tar.gz"
mkdir -p backups
dump="backups/${dump_name}"
tarball="backups/${tar_name}"

# Remove this run's partial files on any failure; older backups are never touched.
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    rm -f "$dump" "$tarball"
    echo "backup failed (exit $status); this run's files were removed" >&2
  fi
}
trap cleanup EXIT

# The database first, then the files, so a stored file never lacks its row.
docker compose exec -T postgres pg_dump -U jobsmith -Fc jobsmith > "$dump"

# tar writes to stdout and this shell writes the file, like the dump above. A
# bind mount of ./backups would have the container user (1000) create the file
# in a folder the host user owns, which fails wherever those uids differ (the
# GitHub runner is 1001), and umask 077 would then hide it from that user.
docker compose run --rm --no-deps -T --entrypoint tar app czf - -C /data . > "$tarball"

chmod 600 "$dump" "$tarball"

# Only now, with both files in place, drop what is older than KEEP_DAYS.
find backups -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'storage-*.tar.gz' \) \
  -mtime "+${keep_days}" -delete

echo "wrote ${dump} and ${tarball}"
