"""Exercise the real POSIX wrapper with an isolated cache and local HTTP fixture."""
import hashlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zipfile import ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
SHELL = (shutil.which("sh") or "C:/Program Files/Git/bin/bash.exe") if os.name == "nt" else shutil.which("bash")


class WrapperDownloadTest(unittest.TestCase):
    def run_wrapper(self, failures=0, checksum=None, maven_exit=0, downloader="wget"):
        archive = io.BytesIO()
        with ZipFile(archive, "w") as zipped:
            entry = ZipInfo("apache-maven-fixture/bin/mvn")
            entry.external_attr = 0o100755 << 16
            zipped.writestr(entry, f"#!/bin/sh\necho MAVEN_FIXTURE_STARTED\nexit {maven_exit}\n")
        payload = archive.getvalue()
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                requests.append(self.path)
                self.send_response(503 if len(requests) <= failures else 200)
                self.end_headers()
                if len(requests) > failures:
                    self.wfile.write(payload)

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory(prefix="cafe-maven-wrapper-") as temp:
                root = Path(temp)
                wrapper = root / "mvnw"
                wrapper.write_text((ROOT / "backend/mvnw").read_text(), newline="\n")
                properties = root / ".mvn/wrapper/maven-wrapper.properties"
                properties.parent.mkdir(parents=True)
                url = f"http://127.0.0.1:{server.server_port}/apache-maven-fixture-bin.zip"
                expected = checksum or hashlib.sha256(payload).hexdigest()
                properties.write_text(f"distributionUrl={url}\ndistributionSha256Sum={expected}\n")
                env = dict(os.environ, MAVEN_USER_HOME=(root / "cache").as_posix(),
                           MVNW_USERNAME="", MVNW_PASSWORD="", MVNW_VERBOSE="true",
                           WRAPPER_TEST_DOWNLOADER=downloader)
                env.pop("MVNW_REPOURL", None)
                # Run the unchanged wrapper, masking only wget capability discovery
                # for the curl case. All other command lookups use Bash's builtin.
                launcher = '''
sleep() { :; }
command() {
  if [ "$#" -ge 2 ] && [ "$1" = "-v" ] && [ "$2" = "wget" ] && [ "$WRAPPER_TEST_DOWNLOADER" = "curl" ]; then
    return 1
  fi
  builtin command "$@"
}
. "$0"
'''
                result = subprocess.run([SHELL, "-c", launcher, wrapper.as_posix(), "verify"], env=env,
                                        capture_output=True, text=True, timeout=30)
                self.assertIn(f"Found {downloader} ... using {downloader}", result.stdout,
                              result.stdout + result.stderr)
                return result, len(requests)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_transient_download_recovers_on_third_attempt(self):
        for downloader in ("wget", "curl"):
            with self.subTest(downloader=downloader):
                result, requests = self.run_wrapper(failures=2, downloader=downloader)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(requests, 3)
                self.assertEqual(result.stdout.count("MAVEN_FIXTURE_STARTED"), 1)

    def test_persistent_download_failure_stops_after_bounded_attempts(self):
        for downloader in ("wget", "curl"):
            with self.subTest(downloader=downloader):
                result, requests = self.run_wrapper(failures=10, downloader=downloader)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(requests, 6 if downloader == "wget" else 3)
                self.assertNotIn("MAVEN_FIXTURE_STARTED", result.stdout)

    def test_curl_fallback_recovers_after_all_wget_attempts_fail(self):
        result, requests = self.run_wrapper(failures=3, downloader="wget")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(requests, 4)
        self.assertIn("falling back after wget failed", result.stdout)
        self.assertEqual(result.stdout.count("MAVEN_FIXTURE_STARTED"), 1)

    def test_checksum_failure_still_prevents_execution(self):
        for downloader in ("wget", "curl"):
            with self.subTest(downloader=downloader):
                result, requests = self.run_wrapper(checksum="0" * 64, downloader=downloader)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(requests, 1)
                self.assertNotIn("MAVEN_FIXTURE_STARTED", result.stdout)
                self.assertIn("Failed to validate Maven distribution SHA-256", result.stderr)

    def test_maven_failure_is_not_retried(self):
        for downloader in ("wget", "curl"):
            with self.subTest(downloader=downloader):
                result, requests = self.run_wrapper(maven_exit=7, downloader=downloader)
                self.assertEqual(result.returncode, 7, result.stdout + result.stderr)
                self.assertEqual(requests, 1)
                self.assertEqual(result.stdout.count("MAVEN_FIXTURE_STARTED"), 1)


if __name__ == "__main__":
    unittest.main()
