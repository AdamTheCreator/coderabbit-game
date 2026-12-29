#!/usr/bin/env bash
# CodeRabbit Verify: succeed once the game answers on http://localhost:4173.
set -euo pipefail

PORT=4173
LOG=/tmp/alert-five-preview.log

for _ in $(seq 1 60); do
  if curl --silent --fail "http://127.0.0.1:${PORT}/" > /dev/null; then
    echo "Alert Five is up at http://localhost:${PORT}"
    exit 0
  fi
  sleep 1
done

echo "Alert Five did not start within 60 seconds." >&2
if [ -f "$LOG" ]; then
  echo "--- preview log ---" >&2
  cat "$LOG" >&2
fi
exit 1
