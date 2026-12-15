#!/usr/bin/env bash
# No real Docker, network traffic, or staging credentials are used by this test.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd -P)/deploy.sh"
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT
mkdir -p "$root/bin" "$root/releases"
export CD_TEST_LOG="$root/calls.log"
export PATH="$root/bin:$PATH"
cat > "$root/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -euo pipefail
while [[ "$1" != -f ]]; do shift; done
release="$(dirname "$2")"
shift 2
id="${release##*/}"
printf '%s %s\n' "$id" "$*" >> "$CD_TEST_LOG"
case "$*" in
  "config --quiet") ;;
  "config --hash db") printf 'db %s\n' "$(cat "$release/mock-db-hash")" ;;
  up*" backend frontend") [[ "$(cat "$release/mock-app")" != broken ]] ;;
  up*" db"|run*" provision"*|"stop frontend backend") ;;
  *) printf 'Unexpected Docker call: %s\n' "$*" >&2; exit 90 ;;
esac
DOCKER
cat > "$root/bin/curl" <<'CURL'
#!/usr/bin/env bash
set -euo pipefail
case "${@: -1}" in
  */healthz) echo '{"status":"UP"}' ;;
  */api/v1/home/highlights) echo '{"newest":[],"mostOrdered":[]}' ;;
  */) echo '<main id="root"></main>' ;;
  *) exit 91 ;;
esac
CURL
chmod +x "$root/bin/docker" "$root/bin/curl"
printf 'STAGING_PORT=28191\nSTAGING_DB_ROOT_PASSWORD=%064d\nSTAGING_DB_PASSWORD=%064d\nSTAGING_AUTH_TOKEN_SECRET=%064d\n' 1 2 3 > "$root/staging.env"
a="$(printf '%040d' 1)-1-1"
b="$(printf '%040d' 2)-1-1"
release() {
  local id="$1" digest="$2" app="$3"
  mkdir -p "$root/releases/$id"
  : > "$root/releases/$id/compose.yml"
  printf 'RELEASE_ID=%s\nSMARTCAFE_BACKEND_IMAGE=smartcafe-cd-back:test\nSMARTCAFE_FRONTEND_IMAGE=smartcafe-cd-front:test\n' "$id" > "$root/releases/$id/release.env"
  printf '%064d\n' 1 > "$root/releases/$id/migrations.sha256"
  printf '%s\n' "$digest" > "$root/releases/$id/mock-db-hash"
  printf '%s\n' "$app" > "$root/releases/$id/mock-app"
}
release "$a" db-v1 healthy
bash "$script" "$root" "$a" --rehearsal --bootstrap-db > "$root/output"
grep -Fx "DEPLOY_OK $a" "$root/output"
grep -Fq " db" "$CD_TEST_LOG"
grep -Fq "run --rm --no-deps" "$CD_TEST_LOG"
[[ "$(cat "$root/current")" == "$a" && -f "$root/database-provisioned" ]]

release "$b" db-v2 healthy
: > "$CD_TEST_LOG"
set +e
bash "$script" "$root" "$b" --rehearsal > "$root/output" 2>&1
rc=$?
set -e
[[ "$rc" -eq 2 && "$(cat "$root/current")" == "$a" ]]
grep -F 'Compose database service changed' "$root/output"
! grep -Eq ' (up|run|pull) ' "$CD_TEST_LOG"

release "$b" db-v1 broken
: > "$CD_TEST_LOG"
set +e
bash "$script" "$root" "$b" --rehearsal > "$root/output" 2>&1
rc=$?
set -e
[[ "$rc" -eq 1 && "$(cat "$root/current")" == "$a" ]]
grep -Fx "ROLLBACK_OK $a" "$root/output"
grep -Fx "$b up -d --no-deps --wait --wait-timeout 180 --pull never backend frontend" "$CD_TEST_LOG"
grep -Fx "$a up -d --no-deps --wait --wait-timeout 180 --pull never backend frontend" "$CD_TEST_LOG"
! grep -Eq ' (up .* db|run|pull)( |$)' "$CD_TEST_LOG"
[[ ! -e "$root/.deploy-lock" ]]
echo 'staging deploy: bootstrap, database change block, app-only rollback passed'