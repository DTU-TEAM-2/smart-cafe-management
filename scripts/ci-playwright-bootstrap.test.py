"""Exercise CI bootstrap retry boundaries without downloading browsers or APT."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SHELL = (shutil.which("sh") or "C:/Program Files/Git/bin/bash.exe") if os.name == "nt" else shutil.which("bash")


class PlaywrightBootstrapTest(unittest.TestCase):
    def bootstrap(self, failures=0, probe_exit=0):
        with tempfile.TemporaryDirectory(prefix="cafe-browser-bootstrap-") as temp:
            counter = Path(temp) / "attempts"
            counter.write_text("0")
            env = dict(os.environ, CI_BOOTSTRAP_SCRIPT=(ROOT / "scripts/ci-install-playwright.sh").as_posix(),
                       CI_BOOTSTRAP_COUNTER=counter.as_posix(), CI_BOOTSTRAP_FAILURES=str(failures),
                       CI_BOOTSTRAP_PROBE_EXIT=str(probe_exit))
            launcher = '''
sleep() { :; }
timeout() {
  printf 'BOUND:%s:%s\n' "$1" "$2"
  shift 2
  "$@"
}
node() {
  if [ "$1" = node_modules/playwright/cli.js ]; then
    test "$2 $3 $4" = 'install --only-shell chromium' || return 91
    count=$(cat "$CI_BOOTSTRAP_COUNTER")
    count=$((count + 1))
    printf '%s' "$count" > "$CI_BOOTSTRAP_COUNTER"
    test "$count" -gt "$CI_BOOTSTRAP_FAILURES"
  else
    echo CHROMIUM_LAUNCH_PROBE
    return "$CI_BOOTSTRAP_PROBE_EXIT"
  fi
}
. "$CI_BOOTSTRAP_SCRIPT"
'''
            # No test suite is invoked; the only real process is the unchanged shell helper.
            result = subprocess.run([SHELL, "-c", launcher], env=env, capture_output=True, text=True, timeout=10)
            return result, int(counter.read_text())

    def test_download_recovers_then_probes_once(self):
        result, count = self.bootstrap(failures=2)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(count, 3)
        self.assertEqual(result.stdout.count("CHROMIUM_LAUNCH_PROBE"), 1)
        self.assertEqual(result.stdout.count("BOUND:--kill-after=10s:120s"), 3)
        self.assertIn("BOUND:--kill-after=5s:30s", result.stdout)

    def test_persistent_download_failure_stops_without_probe(self):
        result, count = self.bootstrap(failures=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(count, 3)
        self.assertNotIn("CHROMIUM_LAUNCH_PROBE", result.stdout)

    def test_launch_failure_is_not_retried_or_masked(self):
        result, count = self.bootstrap(probe_exit=7)
        self.assertEqual(result.returncode, 7, result.stdout + result.stderr)
        self.assertEqual(count, 1)
        self.assertEqual(result.stdout.count("CHROMIUM_LAUNCH_PROBE"), 1)


if __name__ == "__main__":
    unittest.main()
