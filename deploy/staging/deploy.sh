#!/usr/bin/env bash
set -euo pipefail
usage() { echo "usage: deploy.sh ROOT RELEASE_ID [--rehearsal] [--bootstrap-db]" >&2; exit 2; }
(( $# >= 2 && $# <= 4 )) || usage
root="$(cd "$1" && pwd -P)"
id="$2"
shift 2
mode=
bootstrap=false
for option in "$@"; do
  case "$option" in
    --rehearsal) mode=--rehearsal ;;
    --bootstrap-db) bootstrap=true ;;
    *) usage ;;
  esac
done
[[ "$id" =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || usage
envfile="$root/staging.env"
release="$root/releases/$id"
if [[ "$mode" == --rehearsal ]]; then
  # One Compose project per canonical rehearsal path; never reuse someone else's database.
  rehearsal_digest="$(printf '%s' "$root" | sha256sum)"
  project="smartcafe-cd-rehearsal-${rehearsal_digest:0:12}"
else
  project=smartcafe-staging
  [[ "$root" == /opt/smart-cafe-staging ]] || usage
  [[ "$(stat -c '%a' "$envfile")" =~ ^[46]00$ ]] || { echo "staging.env must be private" >&2; exit 2; }
fi
[[ -f "$envfile" && ! -L "$envfile" && -d "$release" && ! -L "$release" ]] || usage

value() {
  local key="$1" file="$2" out
  out="$(sed -n "s/^${key}=//p" "$file" | tr -d '\r')"
  [[ -n "$out" && "$out" != *$'\n'* ]] || return 1
  printf '%s\n' "$out"
}
port="$(value STAGING_PORT "$envfile")"
[[ "$port" =~ ^[1-9][0-9]{3,4}$ ]] && (( port <= 65535 )) || usage
for key in STAGING_DB_ROOT_PASSWORD STAGING_DB_PASSWORD STAGING_AUTH_TOKEN_SECRET; do
  [[ "$(value "$key" "$envfile")" =~ ^[0-9a-f]{64}$ ]] || { echo "Invalid or missing $key" >&2; exit 2; }
done
[[ "$(value STAGING_DB_ROOT_PASSWORD "$envfile")" != "$(value STAGING_DB_PASSWORD "$envfile")" ]] || usage
# Shell variables override --env-file in Compose. Use only the two explicit files.
unset SMARTCAFE_BACKEND_IMAGE SMARTCAFE_FRONTEND_IMAGE STAGING_DB_PASSWORD STAGING_DB_ROOT_PASSWORD STAGING_AUTH_TOKEN_SECRET STAGING_PORT
unset SMTP_HOST SMTP_PORT SMTP_USERNAME SMTP_PASSWORD SMTP_FROM SMTP_AUTH SMTP_STARTTLS SMTP_SSL
unset CLOUDINARY_CLOUD_NAME CLOUDINARY_API_KEY CLOUDINARY_API_SECRET
validate_bundle() {
  local path="$1" backend frontend
  local stage="$path/release.env"
  [[ -f "$path/compose.yml" && -f "$stage" && -f "$path/migrations.sha256" ]] || return 1
  [[ "$(value RELEASE_ID "$stage")" == "${path##*/}" ]] || return 1
  [[ "$(tr -d '\r\n' < "$path/migrations.sha256")" =~ ^[0-9a-f]{64}$ ]] || return 1
  backend="$(value SMARTCAFE_BACKEND_IMAGE "$stage")"
  frontend="$(value SMARTCAFE_FRONTEND_IMAGE "$stage")"
  if [[ "$mode" == --rehearsal ]]; then
    [[ "$backend" =~ ^smartcafe-cd-back:[a-z0-9-]+$ && "$frontend" =~ ^smartcafe-cd-front:[a-z0-9-]+$ ]]
  else
    [[ "$backend" =~ ^ghcr\.io/dtu-team-2/smart-cafe-management-backend@sha256:[0-9a-f]{64}$ &&
       "$frontend" =~ ^ghcr\.io/dtu-team-2/smart-cafe-management-frontend@sha256:[0-9a-f]{64}$ ]]
  fi
}
compose() {
  local path="$1"; shift
  docker compose --project-name "$project" --env-file "$envfile" --env-file "$path/release.env" -f "$path/compose.yml" "$@"
}
smoke() {
  local base="http://127.0.0.1:$port" body attempt
  for ((attempt=1;attempt<=30;attempt++)); do
    if body="$(curl -fsS --max-time 3 "$base/healthz" 2>/dev/null)" &&
       grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"' <<< "$body" &&
       body="$(curl -fsS --max-time 3 "$base/" 2>/dev/null)" &&
       grep -Fq 'id="root"' <<< "$body" &&
       body="$(curl -fsS --max-time 3 "$base/api/v1/home/highlights" 2>/dev/null)" &&
       grep -Eq '^[[:space:]]*\{' <<< "$body"; then
      return 0
    fi
    sleep 2
  done
  return 1
}
validate_bundle "$release" || { echo "Invalid release bundle" >&2; exit 2; }
mkdir "$root/.deploy-lock" || { echo "Another deployment or stale lock exists" >&2; exit 2; }
trap 'rmdir "$root/.deploy-lock"' EXIT
previous=
if [[ -f "$root/current" ]]; then
  prior_id="$(tr -d '\r\n' < "$root/current")"
  [[ "$prior_id" =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || usage
  previous="$root/releases/$prior_id"
  validate_bundle "$previous" || { echo "Previous release bundle is invalid" >&2; exit 2; }
  cmp -s "$previous/migrations.sha256" "$release/migrations.sha256" ||
    { echo "Migration set changed: stop for DBA-approved deploy and recovery plan" >&2; exit 2; }
fi
compose "$release" config --quiet
if [[ -n "$previous" ]]; then
  candidate_db="$(compose "$release" config --hash db)"
  previous_db="$(compose "$previous" config --hash db)"
  [[ -n "$candidate_db" && "$candidate_db" == "$previous_db" ]] ||
    { echo "Compose database service changed: stop for DBA-approved deploy and recovery plan" >&2; exit 2; }
fi
if [[ "$mode" != --rehearsal ]]; then
  if [[ -z "$previous" ]]; then compose "$release" pull db; fi
  compose "$release" pull backend frontend
fi
if [[ -z "$previous" ]]; then
  compose "$release" up -d --wait --wait-timeout 180 --pull never db
fi
if [[ "$bootstrap" == true && -z "$previous" && ! -f "$root/database-provisioned" ]]; then
  # The existing Java tool refuses nonempty or non-*_test schemas.
  # Do not run this as part of Spring startup or use an automatic baseline.
  compose "$release" run --rm --no-deps -T --entrypoint sh backend -ec '
    export TEST_DB_URL="$DB_URL" TEST_DB_USERNAME="$DB_USERNAME" TEST_DB_PASSWORD="$DB_PASSWORD"
    exec java -Dloader.main=vn.codegym.smartcafe.database.DatabaseRehearsal \
      -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher provision'
  printf '%s\n' "$id" > "$root/database-provisioned"
fi
if compose "$release" up -d --no-deps --wait --wait-timeout 180 --pull never backend frontend && smoke; then
  printf '%s\n' "$id" > "$root/current.next"
  mv -f "$root/current.next" "$root/current"
  echo "DEPLOY_OK $id"
  exit 0
fi
echo "Candidate not healthy; leaving database and volumes intact." >&2
if [[ -n "$previous" ]]; then
  if compose "$previous" up -d --no-deps --wait --wait-timeout 180 --pull never backend frontend && smoke; then
    echo "ROLLBACK_OK $prior_id"
  else
    echo "ROLLBACK_FAILED: manual recovery needed" >&2
    exit 3
  fi
else
  compose "$release" stop frontend backend || true
  echo "No previous release. Web/API stopped; database retained." >&2
fi
exit 1
