import assert from "node:assert/strict";
import { test } from "node:test";
import { getCurrentUserApi, loginApi } from "../src/auth/authApi.js";

for (const [rawId, expected] of [
  ["42", 42],
  ["9007199254740991", 9007199254740991],
  ["9007199254740992", "9007199254740992"],
  ["9007199254740993", "9007199254740993"],
  ["9223372036854775807", "9223372036854775807"],
  ['"9007199254740993"', "9007199254740993"],
  ["9223372036854775808", null],
  ["0", null],
  ["-1", null],
  ["9007199254740993.1", null],
  ["1e0", null],
  ["null", null],
]) test("Auth reads the exact JSON ID token " + rawId, async t => {
  const raw = '{"nested":{"id":42},"label":"id: 999","id":' + rawId + '}';
  t.mock.method(globalThis, "fetch", async path => new Response(path.endsWith("/login")
    ? '{"token":"fixture","count":3,"user":' + raw + '}' : raw, {
    headers: { "content-type": "application/json" },
  }));
  const identity = { nested: { id: 42 }, label: "id: 999", id: expected };
  assert.deepEqual(await getCurrentUserApi("fixture"), identity);
  assert.deepEqual(await loginApi("fixture", "fixture"), { token: "fixture", count: 3, user: identity });
});

test("malformed Auth JSON is rejected", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response('{"id":', {
    headers: { "content-type": "application/json" },
  }));
  await assert.rejects(getCurrentUserApi("fixture"), SyntaxError);
});
