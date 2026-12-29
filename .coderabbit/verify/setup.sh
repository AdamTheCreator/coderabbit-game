#!/usr/bin/env bash
# CodeRabbit Verify: prepare the environment.
#
# Runs once when the Verify environment is built, not on every run. In the
# CodeRabbit web app, set the environment's Setup script to:
#
#   bash -e .coderabbit/verify/setup.sh
#
# It must leave tracked files unchanged; node_modules and dist are ignored by git.
set -euo pipefail

npm ci --no-audit --no-fund
npm run build
