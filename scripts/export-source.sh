#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUTPUT="${1:-$ROOT_DIR/blanket-run-source-$STAMP.zip}"

case "$OUTPUT" in
  /*) ;;
  *) OUTPUT="$ROOT_DIR/$OUTPUT" ;;
esac

mkdir -p "$(dirname "$OUTPUT")"
rm -f "$OUTPUT"

cd "$ROOT_DIR"
zip -qr "$OUTPUT" . \
  -x 'node_modules/*' \
  -x 'dist/*' \
  -x '.git/*' \
  -x '.manus-webdev/*' \
  -x '.env' \
  -x '.env.local' \
  -x '.env.production' \
  -x '.env.development.local' \
  -x '.env.test.local' \
  -x 'blanket-run-source-*.zip'

printf 'Created source export: %s\n' "$OUTPUT"
printf 'Secrets and generated folders were excluded (.env*, node_modules, dist, .git).\n'
