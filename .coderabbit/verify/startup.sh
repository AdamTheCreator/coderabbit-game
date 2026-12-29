#!/usr/bin/env bash
# CodeRabbit Verify: start the game before a test run.
#
# Runs on every Verify run, with the pull request's code checked out. In the
# CodeRabbit web app, set the environment's Startup script to:
#
#   bash -e .coderabbit/verify/startup.sh
#
# The game is a static site with no backend and no secrets, so "starting" it
# means: build the code under test, serve it, and wait until it answers.
set -euo pipefail

PORT=4173
LOG=/tmp/alert-five-preview.log

# The pull request may have changed dependencies since the environment was built.
npm ci --prefer-offline --no-audit --no-fund
npm run build

npm run preview -- --host 127.0.0.1 --port "$PORT" --strictPort > "$LOG" 2>&1 &

bash -e .coderabbit/verify/ready.sh
