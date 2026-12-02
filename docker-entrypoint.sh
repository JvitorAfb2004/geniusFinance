#!/bin/sh
set -eu

# Easypanel mounts the volume as root; fix ownership before dropping privileges.
if [ "$(id -u)" = "0" ]; then
  upload_dir="${UPLOAD_DIR:-/app/uploads}"
  mkdir -p "$upload_dir"
  chown -R node:node "$upload_dir"
  exec su-exec node sh "$0" "$@"
fi

if [ "${RUN_MIGRATIONS:-true}" != "false" ]; then
  echo "Applying database migrations..."
  node scripts/migrate.mjs
fi

exec ./node_modules/.bin/react-router-serve build/server/index.js
