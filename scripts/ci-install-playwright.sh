#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir/../frontend"
export PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT="${PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT:-30000}"

# The pinned Ubuntu runner provides browser libraries. Verify them by launching
# the exact Playwright binary instead of updating APT in every parallel shard.
for attempt in 1 2 3; do
  echo "Chromium bootstrap download attempt $attempt/3"
  if timeout --kill-after=10s 120s node node_modules/playwright/cli.js install --only-shell chromium; then
    break
  fi
  if [ "$attempt" -eq 3 ]; then
    echo "Chromium download failed after three bounded attempts" >&2
    exit 1
  fi
  sleep "$((attempt * 5))"
done

# Launch failures are not retried or ignored. Missing libraries must fail CI
# before any test runs, with Playwright's original diagnostic.
timeout --kill-after=5s 30s node --input-type=module <<'JS'
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('about:blank');
  console.log(`Chromium bootstrap verified: ${browser.version()}`);
} finally {
  await browser.close();
}
JS
