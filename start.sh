#!/bin/sh
# Runs the whole app on this computer. Stop it with Ctrl+C.
# Your trial data is kept in .local-data.
set -e
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "First copy .env.example to .env and set ADMIN_PASSWORD."
  exit 1
fi

trap 'kill $api $web 2>/dev/null; wait $firebase' EXIT
trap 'exit 0' INT # Ctrl+C reaches Firebase by itself; a second signal would stop it saving.
trap 'kill -INT $firebase; exit 0' TERM

firebase emulators:start --project demo-hisab --import .local-data --export-on-exit .local-data &
firebase=$!
until curl -s -o /dev/null 127.0.0.1:8080 && curl -s -o /dev/null 127.0.0.1:9099; do
  kill -0 $firebase || exit 1
  sleep 0.5
done
(cd web && npm run -s set-admin)
(cd web && exec node --watch --env-file=../.env server/dev.ts) &
api=$!
(cd web && exec npm run dev -- --strictPort) &
web=$!
wait
