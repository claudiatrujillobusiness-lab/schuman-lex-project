#!/bin/bash
# Runs the French re-run of English analyses from the project folder.
# Called daily by a launchd job; each run stops at the daily AI limit.
set -u
cd "/Users/claudiatrujillo/Claude - sidequest - AN + EU/schuman-lex" || exit 1
echo "--- $(date '+%Y-%m-%d %H:%M:%S') ---"
exec "$(command -v node)" --env-file=.env.local --experimental-sqlite --import tsx --conditions=react-server scripts/rerun-french.mts
