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
  deleteStaff,
  getStaffDetail,
  listStaff,
  saveStaff,
  serializeStaffPayload,
} from "../src/staff/staffApi.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("validateUsername enforces length, leading letter, allowed chars, and reserved names", () => {
  assert.equal(validateUsername(""), "Username không được để trống.");
  assert.equal(validateUsername("   "), "Username không được để trống.");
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
