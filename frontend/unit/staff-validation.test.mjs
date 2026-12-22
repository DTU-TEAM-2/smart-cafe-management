import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  formatBirthday,
  formatSalary,
  validatePhone,
  validateSalary,
  validateStaffForm,
  validateUsername,
} from "../src/staff/staffValidation.js";
import {
  analyzeStaffConflict,
  createInitialStaffForm,
  mergeStaffConflict,
} from "../src/staff/staffConflict.js";
import {
  deleteStaff,
  getStaffDetail,
  listStaff,
  reconcileStaffSave,
  saveStaff,
  serializeStaffPayload,
} from "../src/staff/staffApi.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("validateUsername enforces length, leading letter, allowed chars, and reserved names", () => {
  assert.equal(validateUsername(""), "Tên tài khoản không được để trống.");
  assert.equal(validateUsername("   "), "Tên tài khoản không được để trống.");
  assert.match(validateUsername("user1"), /dài hơn 6 ký tự/);
  assert.match(validateUsername("123456"), /dài hơn 6 ký tự/);
  assert.match(validateUsername("9staff01"), /bắt đầu bằng chữ số/);
  assert.match(validateUsername("admin"), /admin hoặc root/);
  assert.match(validateUsername("ROOT"), /admin hoặc root/);
  assert.match(validateUsername("staff-01"), /gạch dưới/);
  assert.match(validateUsername(`a${"b".repeat(64)}`), /64 ký tự/);
  assert.equal(validateUsername("staff_01"), "");
  assert.equal(validateUsername("NguyenA_2026"), "");
});

test("validatePhone enforces valid Vietnam mobile numbers", () => {
  assert.equal(validatePhone(""), "Số điện thoại không được để trống.");
  assert.match(validatePhone("Số điện thoại *"), /Số điện thoại không hợp lệ/);
  assert.match(validatePhone("0123456789"), /Số điện thoại không hợp lệ/);
  assert.match(validatePhone("09012345"), /Số điện thoại không hợp lệ/);
  assert.match(validatePhone("09012345678"), /Số điện thoại không hợp lệ/);
  assert.match(validatePhone("(+84) 856 363 755"), /Số điện thoại không hợp lệ/);
  assert.match(validatePhone("0".repeat(21)), /20 ký tự/);
  assert.equal(validatePhone("0901234567"), "");
  assert.equal(validatePhone("0387654321"), "");
  assert.equal(validatePhone("+84901234567"), "");
});

test("validateSalary enforces positive integer multiple of 100,000 up to 18 digits", () => {
  assert.match(validateSalary(""), /không được để trống/);
  assert.match(validateSalary("0"), /lớn hơn 0/);
  assert.match(validateSalary("-100000"), /lớn hơn 0/);
  assert.match(validateSalary("6500050"), /bội số của 100\.000/);
  assert.match(validateSalary("6500000.5"), /số nguyên dương/);
  assert.match(validateSalary("1000000000000000000"), /18 chữ số/);
  assert.equal(validateSalary("100000"), "");
  assert.equal(validateSalary("999999999999900000"), "");
});

test("validateStaffForm keeps username immutable when editing and blocks ADMIN demotion", () => {
  const createValid = validateStaffForm({
    username: "staff_alpha",
    fullName: "Nguyễn Văn A",
    email: "alpha@example.invalid",
    phone: "0901234567",
    address: "Đà Nẵng",
    gender: "MALE",
    birthday: "1999-11-11",
    role: "STAFF",
    salary: "7000000",
    avatarMediaId: null,
  });
  assert.deepEqual(createValid.errors, {});
  assert.equal(createValid.normalized.username, "staff_alpha");
  assert.equal(createValid.normalized.role, "STAFF");
  assert.equal(createValid.normalized.salary, "7000000");

  const futureBirthday = validateStaffForm(
    {
      username: "staff_alpha",
      fullName: "Nguyễn Văn A",
      email: "alpha@example.invalid",
      phone: "0901234567",
      address: "Đà Nẵng",
      gender: "FEMALE",
      birthday: "2222-11-11",
      role: "STAFF",
      salary: "7000000",
    },
    { today: "2026-12-02" },
  );
  assert.match(futureBirthday.errors.birthday, /không được lớn hơn ngày hiện tại/);

  const editAdminDemote = validateStaffForm(
    {
      username: "admin",
      fullName: "Quản lý mẫu",
      email: "admin@example.invalid",
      phone: "0901111111",
      address: "Đà Nẵng",
      gender: "",
      birthday: "2026-02-30",
      role: "STAFF",
      salary: "15000000",
    },
    { editing: true, currentRole: "ADMIN", today: "2026-12-02" },
  );
  assert.equal(editAdminDemote.errors.username, undefined);
  assert.match(editAdminDemote.errors.role, /hạ quyền/);
  assert.match(editAdminDemote.errors.birthday, /Ngày sinh không hợp lệ/);
  assert.equal(editAdminDemote.normalized.gender, null);
});

test("formatSalary and formatBirthday preserve exact 18-digit salary and date-only strings", () => {
  assert.equal(formatSalary("999999999999900000"), "999.999.999.999.900.000 VNĐ");
  assert.equal(formatSalary(null), "—");
  assert.equal(formatBirthday("1998-05-20"), "20/05/1998");
  assert.equal(formatBirthday(null), "—");
});

test("serializeStaffPayload preserves 18-digit salary without JS Number rounding", () => {
  const json = serializeStaffPayload(
    {
      username: "staff_high_sal",
      fullName: "Nhân viên lương cao",
      email: "high@example.invalid",
      phone: "0909000111",
      address: "Đà Nẵng",
      gender: null,
      birthday: null,
      role: "STAFF",
      salary: "999999999999900000",
      avatarMediaId: "9007199254740993",
    },
    { editing: false },
  );
  assert.ok(json.includes('"salary":999999999999900000'));
  assert.ok(json.includes('"avatarMediaId":"9007199254740993"'));
});

test("staffApi parses exact 64-bit IDs/salaries and reuses uploaded mediaId across retry", async () => {
  let uploadCount = 0;
  let saveCount = 0;
  const uploadedImages = new WeakMap();
  const fakeFile = new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" });

  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith("/csrf")) {
      return new Response(JSON.stringify({ headerName: "X-CSRF-TOKEN", token: "csrf-123" }), { status: 200 });
    }
    if (url.endsWith("/avatar")) {
      uploadCount += 1;
      return new Response('{"mediaId":9007199254740993,"secureUrl":"https://res.cloudinary.com/demo/image/upload/v1/a.png"}', {
        status: 200,
      });
    }
    if (url === "/api/v1/staff" && options.method === "POST") {
      saveCount += 1;
      if (saveCount === 1) {
        return new Response(JSON.stringify({ detail: "Email đã tồn tại trong hệ thống." }), { status: 409 });
      }
      return new Response(
        '{"id":9007199254740993,"username":"staff_007","fullName":"Nguyễn An","email":"an2@example.invalid","phone":"0901234567","address":"Đà Nẵng","gender":"MALE","birthday":"1998-01-15","role":"STAFF","salary":999999999999900000,"status":"ACTIVE","avatarMediaId":"9007199254740993","avatarUrl":"https://res.cloudinary.com/demo/image/upload/v1/a.png","version":"0"}',
        { status: 201 },
      );
    }
    if (url.startsWith("/api/v1/staff?")) {
      return new Response(
        '{"content":[{"id":9007199254740993,"username":"staff_007","fullName":"Nguyễn An","email":"an2@example.invalid","phone":"0901234567","address":"Đà Nẵng","gender":"MALE","birthday":"1998-01-15","role":"STAFF","salary":999999999999900000,"status":"ACTIVE","avatarUrl":null}],"page":0,"size":10,"totalElements":1,"totalPages":1}',
        { status: 200 },
      );
    }
    if (url === "/api/v1/staff/9007199254740993" && options.method === "GET") {
      return new Response(
        '{"id":"9007199254740993","username":"staff_007","fullName":"Nguyễn An","email":"an2@example.invalid","phone":"0901234567","address":"Đà Nẵng","gender":"MALE","birthday":"1998-01-15","role":"STAFF","salary":"999999999999900000","status":"ACTIVE","avatarMediaId":"9007199254740993","avatarUrl":"https://res.cloudinary.com/demo/image/upload/v1/a.png","version":7}',
        { status: 200 },
      );
    }
    if (url === "/api/v1/staff/9007199254740993" && options.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    return new Response("{}", { status: 404 });
  };

  const draft = {
    username: "staff_007",
    fullName: "Nguyễn An",
    email: "an@example.invalid",
    phone: "0901234567",
    address: "Đà Nẵng",
    gender: "MALE",
    birthday: "1998-01-15",
    role: "STAFF",
    salary: "999999999999900000",
    avatarMediaId: null,
    avatarFile: fakeFile,
  };

  await assert.rejects(
    saveStaff(draft, { editing: false }, "Bearer test", undefined, uploadedImages),
    err => err.status === 409 && err.message === "Email đã tồn tại trong hệ thống.",
  );
  assert.equal(uploadCount, 1);

  const created = await saveStaff(
    { ...draft, email: "an2@example.invalid" },
    { editing: false },
    "Bearer test",
    undefined,
    uploadedImages,
  );
  assert.equal(uploadCount, 1);
  assert.equal(saveCount, 2);
  assert.equal(created.id, "9007199254740993");
  assert.equal(created.salary, "999999999999900000");

  const page = await listStaff({ keyword: "staff" }, "Bearer test");
  assert.equal(page.content[0].id, "9007199254740993");
  assert.equal(page.content[0].salary, "999999999999900000");

  const detail = await getStaffDetail("9007199254740993", "Bearer test");
  assert.equal(detail.version, "7");

  await deleteStaff("9007199254740993", "Bearer test");
});

function sampleRecord(overrides = {}) {
  return {
    id: "42",
    username: "staff_sample",
    fullName: "Nguyễn Mẫu",
    email: "sample@example.invalid",
    phone: "0901234567",
    address: "Đà Nẵng",
    gender: "MALE",
    birthday: "1998-01-15",
    role: "STAFF",
    salary: "7000000",
    status: "ACTIVE",
    avatarMediaId: null,
    avatarUrl: null,
    version: "0",
    ...overrides,
  };
}

test("listStaff enforces pagination, counts, unique IDs, and ACTIVE invariant while allowing empty out-of-range page", async () => {
  const rowA = sampleRecord({ id: "10", username: "staff_a" });
  const rowB = sampleRecord({ id: "11", username: "staff_b" });

  // Valid out-of-range page (used by page-shrink recovery after delete)
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ content: [], page: 1, size: 10, totalElements: 10, totalPages: 1 }), { status: 200 });
  const emptyOverflow = await listStaff({ page: 1, size: 10 }, "Bearer test");
  assert.equal(emptyOverflow.content.length, 0);

  const oversizedPage = Array.from({ length: 11 }, (_, idx) => sampleRecord({ id: String(100 + idx), username: `u_${idx}` }));
  const invalidPayloads = [
    { content: [rowA], page: 1, size: 10, totalElements: 1, totalPages: 1 }, // wrong page
    { content: [rowA], page: 0, size: 5, totalElements: 1, totalPages: 1 }, // wrong size
    { content: [], page: 0, size: 10, totalElements: -1, totalPages: 0 }, // negative total
    { content: [rowA], page: 0, size: 10, totalElements: 11, totalPages: 1 }, // bad totalPages
    { content: [rowA, rowB], page: 0, size: 10, totalElements: 1, totalPages: 1 }, // exceeds totalElements
    { content: oversizedPage, page: 0, size: 10, totalElements: 11, totalPages: 2 }, // exceeds size
    { content: [rowA], page: 0, size: 10, totalElements: 0, totalPages: 0 }, // non-empty when total=0
    { content: [rowA, rowA], page: 0, size: 10, totalElements: 2, totalPages: 1 }, // duplicate id
    { content: [sampleRecord({ id: "12", status: "INACTIVE" })], page: 0, size: 10, totalElements: 1, totalPages: 1 }, // non-ACTIVE
  ];

  for (const payload of invalidPayloads) {
    globalThis.fetch = async () => new Response(JSON.stringify(payload), { status: 200 });
    await assert.rejects(listStaff({ page: 0, size: 10 }, "Bearer test"), /Dữ liệu danh sách nhân viên không hợp lệ/);
  }
});

test("getStaffDetail verifies requested id, ACTIVE status, rejects malformed avatarMediaId, and calls onForbidden on 403", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify(sampleRecord({ id: "99" })), { status: 200 });
  await assert.rejects(getStaffDetail("1", "Bearer test"), /Dữ liệu chi tiết nhân viên không hợp lệ/);

  globalThis.fetch = async () => new Response(JSON.stringify(sampleRecord({ id: "1", status: "INACTIVE" })), { status: 200 });
  await assert.rejects(getStaffDetail("1", "Bearer test"), /Dữ liệu chi tiết nhân viên không hợp lệ/);

  for (const badMediaId of ['"abc"', '"0"', "true", '"9223372036854775808"']) {
    globalThis.fetch = async () =>
      new Response(`{"id":"1","username":"staff_sample","fullName":"Nguyễn Mẫu","email":"s@example.invalid","phone":"0901234567","role":"STAFF","status":"ACTIVE","avatarMediaId":${badMediaId},"version":"0"}`, { status: 200 });
    await assert.rejects(getStaffDetail("1", "Bearer test"), /Định danh nhân viên hoặc ảnh không hợp lệ/);
  }

  let forbiddenCalls = 0;
  let unauthorizedCalls = 0;
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403 });
  await assert.rejects(
    getStaffDetail("1", {
      header: "Bearer test",
      onForbidden: () => {
        forbiddenCalls += 1;
      },
      onUnauthorized: () => {
        unauthorizedCalls += 1;
      },
    }),
    err => err.status === 403,
  );
  assert.equal(forbiddenCalls, 1);
  assert.equal(unauthorizedCalls, 0);
});

test("saveStaff marks transport, 408, body read, and field mismatch failures uncertain with pendingSave while keeping GET /csrf safe to retry", async () => {
  const draft = {
    username: "staff_sync",
    fullName: "Trần Kiểm Chứng",
    email: "sync@example.invalid",
    phone: "0901234567",
    address: "Đà Nẵng",
    gender: "FEMALE",
    birthday: "1999-05-05",
    role: "STAFF",
    salary: "7500000",
    avatarMediaId: null,
  };

  // GET /csrf 503 is BEFORE mutation: must NOT mark uncertain or attach pendingSave
  globalThis.fetch = async () => new Response("{}", { status: 503 });
  await assert.rejects(
    saveStaff(draft, { editing: false }, "Bearer test"),
    err => err.status === 503 && !err.uncertain && !err.pendingSave,
  );

  // HTTP 408 on POST after CSRF -> uncertain + pendingSave
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith("/csrf")) {
      return new Response(JSON.stringify({ headerName: "X-CSRF-TOKEN", token: "csrf-1" }), { status: 200 });
    }
    if (options.method === "POST") {
      return new Response("{}", { status: 408 });
    }
    return new Response("{}", { status: 404 });
  };
  await assert.rejects(
    saveStaff(draft, { editing: false }, "Bearer test"),
    err => err.uncertain === true && err.pendingSave?.payload?.username === "staff_sync",
  );

  // Broken response stream after 201 OK -> uncertain + pendingSave
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith("/csrf")) {
      return new Response(JSON.stringify({ headerName: "X-CSRF-TOKEN", token: "csrf-1" }), { status: 200 });
    }
    if (options.method === "POST") {
      return {
        ok: true,
        status: 201,
        text: async () => {
          throw new Error("Stream truncated");
        },
      };
    }
    return new Response("{}", { status: 404 });
  };
  await assert.rejects(
    saveStaff(draft, { editing: false }, "Bearer test"),
    err => err.uncertain === true && err.pendingSave?.payload?.salary === "7500000",
  );

  // HTTP 200 PUT with mismatched version/field -> uncertain + pendingSave
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith("/csrf")) {
      return new Response(JSON.stringify({ headerName: "X-CSRF-TOKEN", token: "csrf-1" }), { status: 200 });
    }
    if (options.method === "PUT") {
      return new Response(JSON.stringify(sampleRecord({ id: "42", version: "1" })), { status: 200 }); // wrong email/fullName & expected v2
    }
    return new Response("{}", { status: 404 });
  };
  await assert.rejects(
    saveStaff(draft, { editing: true, id: "42", version: "1", expectedUsername: "staff_sample" }, "Bearer test"),
    err => err.uncertain === true && err.pendingSave?.editing === true && err.pendingSave?.id === "42",
  );
});

test("reconcileStaffSave verifies exact identity, version, and fields for both POST and PUT lost ACKs", async () => {
  const createPending = {
    editing: false,
    id: null,
    version: null,
    expectedUsername: "staff_01",
    payload: {
      username: "staff_01",
      fullName: "Nguyễn A",
      email: "a@example.invalid",
      phone: "0901234567",
      address: "Đà Nẵng",
      gender: "MALE",
      birthday: "1998-01-15",
      role: "STAFF",
      salary: "7000000",
      avatarMediaId: "801",
    },
  };

  // POST reconcile finds prefix sibling staff_010 first, selects exact staff_01, and checks detail fields + avatarMediaId
  globalThis.fetch = async url => {
    if (url.startsWith("/api/v1/staff?")) {
      return new Response(
        JSON.stringify({
          content: [
            sampleRecord({ id: "50", username: "staff_010" }),
            sampleRecord({ id: "51", username: "staff_01", fullName: "Nguyễn A", email: "a@example.invalid" }),
          ],
          page: 0,
          size: 100,
          totalElements: 2,
          totalPages: 1,
        }),
        { status: 200 },
      );
    }
    if (url === "/api/v1/staff/51") {
      return new Response(
        JSON.stringify(
          sampleRecord({
            id: "51",
            username: "staff_01",
            fullName: "Nguyễn A",
            email: "a@example.invalid",
            avatarMediaId: "801",
            version: "0",
          }),
        ),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 404 });
  };
  const confirmedCreate = await reconcileStaffSave(createPending, "Bearer test");
  assert.equal(confirmedCreate.id, "51");

  // Same username on server but DIFFERENT fields/salary (e.g. concurrent creator) must NOT succeed
  globalThis.fetch = async url => {
    if (url.startsWith("/api/v1/staff?")) {
      return new Response(
        JSON.stringify({
          content: [sampleRecord({ id: "51", username: "staff_01" })],
          page: 0,
          size: 100,
          totalElements: 1,
          totalPages: 1,
        }),
        { status: 200 },
      );
    }
    if (url === "/api/v1/staff/51") {
      return new Response(
        JSON.stringify(
          sampleRecord({
            id: "51",
            username: "staff_01",
            fullName: "Người Khác Tạo",
            email: "other@example.invalid",
            avatarMediaId: "801",
            version: "0",
          }),
        ),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 404 });
  };
  await assert.rejects(
    reconcileStaffSave(createPending, "Bearer test"),
    err => err.code === "RECONCILE_MISMATCH",
  );

  // PUT reconcile: succeeds on version + 1 + matching fields, rejects if version stayed unchanged
  const updatePending = {
    editing: true,
    id: "51",
    version: "2",
    expectedUsername: "staff_01",
    payload: { ...createPending.payload, fullName: "Nguyễn A Mới", version: "2" },
  };
  delete updatePending.payload.username;

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify(
        sampleRecord({
          id: "51",
          username: "staff_01",
          fullName: "Nguyễn A",
          email: "a@example.invalid",
          avatarMediaId: "801",
          version: "2",
        }),
      ),
      { status: 200 },
    );
  await assert.rejects(reconcileStaffSave(updatePending, "Bearer test"), err => err.code === "RECONCILE_NOT_COMMITTED");

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify(
        sampleRecord({
          id: "51",
          username: "staff_01",
          fullName: "Nguyễn A Mới",
          email: "a@example.invalid",
          avatarMediaId: "801",
          version: "3",
        }),
      ),
      { status: 200 },
    );
  const confirmedUpdate = await reconcileStaffSave(updatePending, "Bearer test");
  assert.equal(confirmedUpdate.version, "3");
});

test("analyzeStaffConflict & mergeStaffConflict merge untouched server fields cleanly and require explicit resolution on two-way conflicts", () => {
  const baseRecord = sampleRecord({
    id: "3",
    username: "staff_thuha",
    fullName: "Trần Thu Hà",
    phone: "0908887766",
    address: "Hải Châu, Đà Nẵng",
    salary: "6000000",
    avatarMediaId: "501",
    avatarUrl: "/images/latte.jpg",
    version: "1",
  });
  const baseForm = createInitialStaffForm(baseRecord);

  // Admin A only edits fullName; Admin B changed salary & phone on server (v2)
  const localForm = { ...baseForm, fullName: "Trần Thu Hà Mới" };
  const serverForm = createInitialStaffForm({
    ...baseRecord,
    phone: "0909998888",
    salary: "8000000",
    avatarMediaId: "602",
    avatarUrl: "/images/story-barista.jpg",
    version: "2",
  });

  const nonConflictingAnalysis = analyzeStaffConflict(baseForm, localForm, serverForm);
  assert.deepEqual(
    nonConflictingAnalysis.serverOnlyFields.map(f => f.field),
    ["phone", "salary", "avatar"],
  );
  assert.deepEqual(
    nonConflictingAnalysis.localOnlyFields.map(f => f.field),
    ["fullName"],
  );
  assert.equal(nonConflictingAnalysis.twoWayConflicts.length, 0);

  const mergedNonConflict = mergeStaffConflict(baseForm, localForm, serverForm);
  assert.equal(mergedNonConflict.fullName, "Trần Thu Hà Mới");
  assert.equal(mergedNonConflict.salary, "8000000");
  assert.equal(mergedNonConflict.phone, "0909998888");
  assert.equal(mergedNonConflict.avatarMediaId, "602");

  // Two-way conflict on phone + converged edit on address
  const draftFile = { name: "new-avatar.png" };
  const localConflict = {
    ...baseForm,
    phone: "0901112233",
    address: "Thanh Khê, Đà Nẵng",
    avatarFile: draftFile,
    avatarUrl: "data:image/png;base64,abc",
  };
  const serverConflict = createInitialStaffForm({
    ...baseRecord,
    phone: "0909998888",
    address: "Thanh Khê, Đà Nẵng",
    salary: "9000000",
    avatarMediaId: "602",
    avatarUrl: "/images/story-barista.jpg",
    version: "2",
  });

  const twoWay = analyzeStaffConflict(baseForm, localConflict, serverConflict);
  assert.deepEqual(
    twoWay.twoWayConflicts.map(f => f.field),
    ["phone", "avatar"],
  );
  assert.deepEqual(
    twoWay.serverOnlyFields.map(f => f.field),
    ["salary"],
  );
  assert.deepEqual(
    twoWay.convergedFields.map(f => f.field),
    ["address"],
  );

  assert.throws(
    () => mergeStaffConflict(baseForm, localConflict, serverConflict, { phone: "local" }),
    /Ảnh đại diện/,
  );

  const resolved = mergeStaffConflict(baseForm, localConflict, serverConflict, {
    phone: "local",
    avatar: "server",
  });
  assert.equal(resolved.phone, "0901112233");
  assert.equal(resolved.salary, "9000000");
  assert.equal(resolved.address, "Thanh Khê, Đà Nẵng");
  assert.equal(resolved.avatarFile, null);
  assert.equal(resolved.avatarMediaId, "602");
});

test("staff list accepts a legacy account without a phone, but not a non-text phone", async () => {
  const account = { id: "1", username: "manager01", fullName: "Manager", email: "manager@example.test", phone: null,
    role: "ADMIN", status: "ACTIVE", salary: null };
  globalThis.fetch = async () => Response.json({
    content: [account], page: 0, size: 10, totalElements: 1, totalPages: 1,
  });
  const page = await listStaff({}, "Bearer test");
  assert.equal(page.content[0].phone, null);
  account.phone = 123;
  await assert.rejects(listStaff({}, "Bearer test"));
});
