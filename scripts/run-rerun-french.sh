#!/bin/bash
# Runs the French re-run of English analyses from the project folder.
# Run it from the project root (or adapt the path below); each run stops at the daily AI limit.
set -u
cd "$(dirname "$(dirname "$0")")" || exit 1
echo "--- $(date '+%Y-%m-%d %H:%M:%S') ---"
exec "$(command -v node)" --env-file=.env.local --experimental-sqlite --import tsx --conditions=react-server scripts/rerun-french.mts
