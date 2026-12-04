import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = new URL("../backend/src/test/java/", import.meta.url);
const javaRoot = fileURLToPath(source);
const surefireTest = /(?:^Test.*|.*(?:Test|Tests|TestCase))\.java$/;

// These classes boot multiple Spring contexts or perform multiple real database rehearsals.
const isolated = new Set([
  "OtpEmailChangeRaceIntegrationTest.java",
  "OtpIntegrationTest.java",
  "OtpPoolIntegrationTest.java",
  "OtpRetryLifecycleIntegrationTest.java",
  "OtpVerifyResendRaceIntegrationTest.java",
  "BillMySqlIntegrationTest.java",
  "CustomerActionsMySqlTest.java",
  "DatabaseMigrationSafetyTest.java",
  "ProfileMySqlTest.java",
  "VerifiedDatabaseMigrationTest.java",
  "MenuIntegrationTest.java",
  "NewsImageMySqlTest.java",
  "NewsReviewMySqlTest.java",
]);

export function backendMatrix(javaFiles) {
  const groups = new Map();
  for (const file of [...javaFiles].sort()) {
    const segments = file.split("/");
    const name = segments.pop();
    if (!surefireTest.test(name)) continue;
    const group = isolated.has(name) ? name.slice(0, -5) : segments.at(-1) ?? "root";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(file);
  }
  if (!groups.size || groups.size > 256) throw new Error("Invalid Maven matrix size");
  return { include: [...groups].map(([suite, tests]) => ({ suite, tests: tests.join(",") })) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const files = readdirSync(javaRoot, { recursive: true }).map(path => path.replaceAll("\\", "/"));
  process.stdout.write(JSON.stringify(backendMatrix(files)));
}
