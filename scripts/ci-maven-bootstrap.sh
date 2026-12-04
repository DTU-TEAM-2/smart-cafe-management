#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../backend"
for delay in 2 5; do
  if sh mvnw -v; then
    exit 0
  fi
  echo "::warning::Maven Wrapper bootstrap failed. Retrying in ${delay}s."
  sleep "$delay"
done
sh mvnw -v
