import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { tableRequest, tableWriteBody } from "../src/tables/tableApi.js";

const row = { id: "101", code: "TB001", name: "Bàn TB001", status: "ACTIVE", state: "Tốt", empty: true, version: 0 };
const page = { items: [row], total: 1, page: 0, size: 10 };
function reply(value, status = 200, raw = false) {
  mock.method(globalThis, "fetch", async () => new Response(status === 204 ? null : raw ? value : JSON.stringify(value), { status }));
}
afterEach(() => mock.restoreAll());

for (const version of ["0", "9007199254740991", "9007199254740992", "9007199254740993", "9223372036854775807"]) {
  test(`table version ${version} is read and serialized without rounding`, async () => {
    reply(JSON.stringify({ ...page, items: [{ ...row, version: "VERSION" }] }).replace('"VERSION"', version), 200, true);
    const result = await tableRequest("Bearer test", "?page=0&size=10");
    assert.equal(result.items[0].version, version);
    assert.equal(tableWriteBody({ state: "Lỗi", expectedVersion: result.items[0].version }), `{"state":"Lỗi","expectedVersion":${version}}`);
    mock.restoreAll();
    mock.method(globalThis, "fetch", async url => {
      assert.ok(url.endsWith(`?expectedVersion=${version}`));
      return new Response(null, { status: 204 });
    });
    await tableRequest("Bearer test", `/101?expectedVersion=${version}`, { method: "DELETE" });
  });
}

for (const version of ["-1", "01", "1.0", "1e0", "9223372036854775808", 9007199254740992, null, true]) {
  test(`invalid outbound version ${JSON.stringify(version)} is rejected`, () => {
    assert.throws(() => tableWriteBody({ state: "Lỗi", expectedVersion: version }));
  });
}

for (const [label, value] of [
  ["null", null], ["bad id", { ...page, items: [{ ...row, id: 101 }] }],
  ["id overflow", { ...page, items: [{ ...row, id: "9223372036854775808" }] }],
  ["fractional version", { ...page, items: [{ ...row, version: 0.5 }] }],
  ["object masquerading as version", { ...page, items: [{ ...row, version: { isLosslessNumber: true, value: "0" } }] }],
  ["version overflow", { ...page, items: [{ ...row, version: "9223372036854775808" }] }],
  ["state mismatch", { ...page, items: [{ ...row, state: "Lỗi" }] }],
  ["bad occupancy", { ...page, items: [{ ...row, empty: "true" }] }],
  ["archived", { ...page, items: [{ ...row, status: "ARCHIVED" }] }],
  ["wrong page", { ...page, page: 1 }], ["wrong size", { ...page, size: 20 }],
  ["wrong count", { ...page, total: 2 }], ["negative count", { ...page, total: -1 }],
  ["duplicate id", { ...page, total: 2, items: [row, { ...row, code: "TB002" }] }],
  ["duplicate code", { ...page, total: 2, items: [row, { ...row, id: "102", code: "tb001" }] }],
]) {
  test(`list rejects ${label}`, async () => {
    reply(value);
    await assert.rejects(tableRequest("Bearer test", "?page=0&size=10"));
  });
}

for (const [method, status] of [["GET", 201], ["POST", 200], ["POST", 204], ["PATCH", 201], ["PATCH", 204], ["DELETE", 200], ["DELETE", 202]]) {
  test(`${method} rejects success status ${status} outside its contract`, async () => {
    reply(row, status);
    await assert.rejects(tableRequest("Bearer test", "", { method, body: JSON.stringify({ code: "TB001", state: "Tốt" }) }));
  });
}

for (const [label, value] of [
  ["null", null], ["wrong id", { ...row, id: "102", state: "Lỗi", status: "OUT_OF_SERVICE", version: 1 }],
  ["wrong code", { ...row, code: "TB002", state: "Lỗi", status: "OUT_OF_SERVICE", version: 1 }],
  ["wrong state", { ...row, version: 1 }],
  ["wrong version", { ...row, state: "Lỗi", status: "OUT_OF_SERVICE", version: 2 }],
]) {
  test(`PATCH rejects ${label} before confirming save`, async () => {
    reply(value);
    await assert.rejects(tableRequest("Bearer test", "/101", { method: "PATCH", expectedTable: { ...row, version: "0" }, body: tableWriteBody({ state: "Lỗi", expectedVersion: "0" }) }));
  });
}

for (const change of [{ code: "TB002" }, { state: "Lỗi", status: "OUT_OF_SERVICE" }, { version: 1 }, { name: "Different" }, { empty: false }]) {
  test(`POST rejects response mismatch ${JSON.stringify(change)}`, async () => {
    reply({ ...row, ...change }, 201);
    await assert.rejects(tableRequest("Bearer test", "", { method: "POST", body: JSON.stringify({ code: "tb001", state: "Tốt" }) }));
  });
}

test("PATCH accepts the exact next BIGINT version", async () => {
  reply(JSON.stringify({ ...row, status: "OUT_OF_SERVICE", state: "Lỗi", version: "VERSION" }).replace('"VERSION"', '9007199254740994'), 200, true);
  const result = await tableRequest("Bearer test", "/101", { method: "PATCH", expectedTable: { ...row, version: "9007199254740993" }, body: tableWriteBody({ state: "Lỗi", expectedVersion: "9007199254740993" }) });
  assert.equal(result.version, "9007199254740994");
});

test("GET detail rejects a different object", async () => {
  reply(row);
  await assert.rejects(tableRequest("Bearer test", "/102"));
});
