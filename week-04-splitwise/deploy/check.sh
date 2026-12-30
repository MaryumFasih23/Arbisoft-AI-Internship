#!/usr/bin/env bash
# Checks a running deployment on this computer. The certificate of "localhost" is not trusted.
set -euo pipefail
compose="docker compose -f $(dirname "$0")/compose.yaml"
get() { curl --silent --show-error --insecure --retry 10 --retry-all-errors "$@"; }
expect() { grep --quiet --ignore-case -- "$2" <<<"$3" && echo "ok: $1" || { echo "FAILED: $1"; echo "$3"; exit 1; }; }

expect 'the API reaches the database' '"status":"ok"' "$(get https://localhost/api/health)"
expect 'plain HTTP is redirected' '^location: https://' "$(get --head http://localhost/)"
expect 'the page is served for every address' '<div id="root">' "$(get https://localhost/groups/any)"
headers=$(get --head https://localhost/)
expect 'browsers must use HTTPS' '^strict-transport-security:' "$headers"
expect 'scripts from elsewhere are blocked' "script-src 'self'" "$headers"
expect 'unknown API addresses return JSON' '"code":"NOT_FOUND"' "$(get https://localhost/api/none)"
expect 'other sites are refused' '"code":"FORBIDDEN"' "$(get -X POST -H 'Origin: https://evil.example' https://localhost/api/auth/refresh)"
expect 'tables exist' 'expense_splits' "$($compose exec -T database psql -U app -d shared_expenses -c '\dt')"

$compose stop app
expect 'the server finishes cleanly' '^0$' "$($compose ps --all --format '{{.ExitCode}}' app)"
