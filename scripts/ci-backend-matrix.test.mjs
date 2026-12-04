import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { backendMatrix } from "./ci-backend-matrix.mjs";

const fixture = [
  "example/auth/OtpIntegrationTest.java",
  "example/auth/TestDatabase.java",
  "example/auth/TokenServiceTests.java",
  "example/news/FeedTestCase.java",
  "example/news/FeedFixture.java",
];

test("uses Surefire's default names and isolates expensive classes", () => {
  const matrix = backendMatrix(fixture);
  assert.deepEqual(matrix.include, [
    { suite: "OtpIntegrationTest", tests: fixture[0] },
    { suite: "auth", tests: fixture.slice(1, 3).join(",") },
    { suite: "news", tests: fixture[3] },
  ]);
  assert.deepEqual(backendMatrix([...fixture].reverse()), matrix);
});

test("every existing Surefire candidate appears once and new packages still run", () => {
  const root = new URL("../backend/src/test/java/", import.meta.url);
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /^(Test.*|.*Test|.*Tests|.*TestCase)\.java$/.test(entry.name))
    .map(entry => entry.parentPath.replaceAll("\\", "/") + "/" + entry.name)
    .map(path => path.slice(path.indexOf("/src/test/java/") + "/src/test/java/".length));
  const added = "example/newpackage/NewFeatureTest.java";
  const result = backendMatrix([...files, added]).include;
  assert.equal(new Set(result.map(group => group.suite)).size, result.length);
  assert.deepEqual(result.flatMap(group => group.tests.split(",")).sort(), [...files, added].sort());
  assert.ok(result.some(group => group.tests === added));
});

test("an empty test plan fails visibly", () => {
  assert.throws(() => backendMatrix(["example/Fixture.java"]), /Invalid Maven matrix size/);
});
