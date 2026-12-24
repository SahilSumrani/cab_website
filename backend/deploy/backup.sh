#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="backups/cab-$stamp.dump"
docker compose exec -T db pg_dump -U cab -d cab -Fc > "$target.tmp"
mv "$target.tmp" "$target"
echo "Backup written: $target. Copy to encrypted off-site storage."
