import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectFieldContrast } from "./field-contrast.js";

const SELF_ADMIN = {
  id: "1",
  username: "admin_root",
  fullName: "Quản trị viên Mẫu",
  name: "Quản trị viên Mẫu",
  email: "admin@example.invalid",
  phone: "0901000001",
  address: "295 Nguyễn Tất Thành, Đà Nẵng",
  gender: "MALE",
  birthday: "1995-03-10",
  role: "ADMIN",
  salary: "18000000",
  status: "ACTIVE",
  avatarMediaId: null,
  avatarUrl: null,
  version: "2",
};

const STAFF_USER = {
  id: "2",
  username: "staff_demo",
  fullName: "Nhân viên Mẫu",
  name: "Nhân viên Mẫu",
  email: "staff@example.invalid",
  phone: "0902000002",
  address: "Đà Nẵng",
  gender: "FEMALE",
  birthday: "1999-07-15",
  role: "STAFF",
  salary: "7000000",
  status: "ACTIVE",
  avatarMediaId: null,
  avatarUrl: null,
  version: "0",
};

function makeDataset() {
  const rows = [
    { ...SELF_ADMIN },
    {
      id: "9007199254740993",
      username: "admin_second",
      fullName: "Quản lý Thứ Hai",
      email: "admin2@example.invalid",
      phone: "0901000099",
      address: "100 Lê Duẩn, Đà Nẵng",
      gender: "FEMALE",
      birthday: "1996-08-20",
      role: "ADMIN",
      salary: "999999999999900000",
      status: "ACTIVE",
      avatarMediaId: null,
      avatarUrl: null,
      version: "4",
    },
    {
      id: "3",
      username: "staff_percent_%",
      fullName: "Trần Thu Hà !",
      email: "thuha@example.invalid",
      phone: "0908887766",
      address: "Hải Châu, Đà Nẵng",
      gender: "FEMALE",
      birthday: "2000-05-15",
      role: "STAFF",
      salary: "7500000",
      status: "ACTIVE",
      avatarMediaId: "501",
      avatarUrl: "/images/latte.jpg",
      version: "1",
    },
  ];
  for (let i = 4; i <= 14; i += 1) {
    rows.push({
      id: String(i),
      username: `staff_mem_${String(i).padStart(2, "0")}`,
      fullName: `Nhân viên Tổng hợp ${i}`,
      email: `mem${i}@example.invalid`,
      phone: `09050000${String(i).padStart(2, "0")}`,
      address: "Đà Nẵng",
      gender: i % 2 === 0 ? "MALE" : "FEMALE",
      birthday: "1998-01-10",
      role: "STAFF",
      salary: String(6000000 + i * 100000),
      status: "ACTIVE",
      avatarMediaId: null,
      avatarUrl: null,
      version: "0",
    });
  }
  return rows;
}

async function signInAs(page, account) {
  await page.addInitScript(() => {
    sessionStorage.setItem("smart_cafe_token", "fixture-staff-token");
  });
  await page.route("**/api/v1/auth/me", route =>
    route.fulfill({ json: { ...account, fullName: account.fullName } }),
  );
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/home/notifications", route =>
    route.fulfill({ json: { recipientId: account.id, items: [] } }),
  );
  await page.route("**/api/v1/home/highlights", route =>
    route.fulfill({ json: { newest: [], mostOrdered: [] } }),
  );
}

async function createPngBuffer(page, width = 2, height = 2) {
  const b64 = await page.evaluate(
    ({ w, h }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#d5a953";
      ctx.fillRect(0, 0, w, h);
      return canvas.toDataURL("image/png").split(",")[1];
    },
    { w: width, h: height },
  );
  return Buffer.from(b64, "base64");
}

function setupStaffMock(page, initialRows = makeDataset(), { expectedToken = "fixture-staff-token" } = {}) {
  let rows = initialRows.map(r => ({ ...r }));
  let activeToken = expectedToken;
  let nextId = 100;
  let nextMediaId = 800;
  let uploads = 0;
  let creates = 0;
  let updates = 0;
  let deletes = 0;
  const searchQueries = [];
  let forceListError = false;
  let forceDetailErrorOnce = false;
  let forceUploadErrorOnce = false;
  let forceCreateConflictOnce = false;
  let forceCreateLostAckOnce = false;
  let forceUpdateConflictOnce = false;
  let conflictServerPatch = null;
  let forceUpdateLostAckOnce = false;
  let holdUpdatePromise = null;

  page.route("**/api/v1/staff**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (activeToken != null) {
      expect(request.headers().authorization).toBe(`Bearer ${activeToken}`);
    }

    if (path === "/api/v1/staff/csrf") {
      return route.fulfill({ json: { headerName: "X-CSRF-TOKEN", token: "staff-csrf-token" } });
    }

    if (path === "/api/v1/staff/avatar" && request.method() === "POST") {
      expect(request.headers()["x-csrf-token"]).toBe("staff-csrf-token");
      expect(request.headers()["content-type"]).toContain("multipart/form-data");
      uploads += 1;
      if (forceUploadErrorOnce) {
        forceUploadErrorOnce = false;
        return route.fulfill({
          status: 503,
          json: { detail: "Dịch vụ Cloudinary chưa được cấu hình." },
        });
      }
      const mediaId = String(++nextMediaId);
      return route.fulfill({
        status: 200,
        json: {
          mediaId,
          secureUrl: "/images/story-barista.jpg",
        },
      });
    }

    if (path === "/api/v1/staff" && request.method() === "GET") {
      if (forceListError) {
        return route.fulfill({
          status: 503,
          json: { detail: "Máy chủ tạm thời không khả dụng." },
        });
      }
      const pageNum = Number(url.searchParams.get("page") || "0");
      const size = Number(url.searchParams.get("size") || "10");
      const keyword = (url.searchParams.get("keyword") || "").trim();
      const kwLower = keyword.toLowerCase();
      const uFilter = (url.searchParams.get("username") || "").trim().toLowerCase();
      const nFilter = (url.searchParams.get("name") || "").trim().toLowerCase();
      const pFilter = (url.searchParams.get("phone") || "").trim();
      searchQueries.push({ keyword, username: uFilter, name: nFilter, phone: pFilter, page: pageNum, size });

      const roleFilter = url.searchParams.get("role");
      const active = rows.filter(r => r.status === "ACTIVE" && (!roleFilter || r.role === roleFilter));
      const filtered = active.filter(r => {
        if (!kwLower && !uFilter && !nFilter && !pFilter) return true;
        const matchKeyword =
          kwLower &&
          (r.username.toLowerCase().includes(kwLower) ||
            r.fullName.toLowerCase().includes(kwLower) ||
            r.phone.includes(keyword));
        const matchUser = uFilter && r.username.toLowerCase().includes(uFilter);
        const matchName = nFilter && r.fullName.toLowerCase().includes(nFilter);
        const matchPhone = pFilter && r.phone.includes(pFilter);
        return Boolean(matchKeyword || matchUser || matchName || matchPhone);
      });

      const totalElements = filtered.length;
      const totalPages = Math.ceil(totalElements / size);
      const slice = filtered.slice(pageNum * size, pageNum * size + size);
      return route.fulfill({
        json: {
          content: slice,
          page: pageNum,
          size,
          totalElements,
          totalPages,
        },
      });
    }

    if (path === "/api/v1/staff" && request.method() === "POST") {
      expect(request.headers()["x-csrf-token"]).toBe("staff-csrf-token");
      creates += 1;
      const body = request.postDataJSON();
      if (forceCreateConflictOnce) {
        forceCreateConflictOnce = false;
        return route.fulfill({
          status: 409,
          json: { detail: "Username đã tồn tại trong hệ thống." },
        });
      }
      if (rows.some(r => r.username === body.username)) {
        return route.fulfill({ status: 409, json: { detail: "Username đã tồn tại trong hệ thống." } });
      }
      const created = {
        id: String(++nextId),
        username: body.username,
        fullName: body.fullName,
        email: body.email,
        phone: body.phone,
        address: body.address,
        gender: body.gender ?? null,
        birthday: body.birthday ?? null,
        role: body.role || "STAFF",
        salary: String(body.salary),
        status: "ACTIVE",
        avatarMediaId: body.avatarMediaId ?? null,
        avatarUrl: body.avatarMediaId ? "/images/story-barista.jpg" : null,
        version: "0",
      };
      rows.push(created);
      if (forceCreateLostAckOnce) {
        forceCreateLostAckOnce = false;
        return route.fulfill({
          status: 504,
          json: { detail: "Gateway Timeout" },
        });
      }
      return route.fulfill({ status: 201, json: created });
    }

    const detailMatch = /^\/api\/v1\/staff\/(\d+)$/.exec(path);
    if (detailMatch) {
      const targetId = detailMatch[1];
      const idx = rows.findIndex(r => r.id === targetId && r.status === "ACTIVE");
      if (idx === -1) {
        return route.fulfill({ status: 404, json: { detail: "Nhân viên không tồn tại." } });
      }
      if (request.method() === "GET") {
        if (forceDetailErrorOnce) {
          forceDetailErrorOnce = false;
          return route.fulfill({
            status: 503,
            json: { detail: "Máy chủ tạm thời không khả dụng (HTTP 503)." },
          });
        }
        return route.fulfill({ json: rows[idx] });
      }
      if (request.method() === "PUT") {
        expect(request.headers()["x-csrf-token"]).toBe("staff-csrf-token");
        if (holdUpdatePromise) {
          await holdUpdatePromise;
        }
        updates += 1;
        const body = request.postDataJSON();
        expect(body.username).toBeUndefined();
        if (forceUpdateConflictOnce) {
          forceUpdateConflictOnce = false;
          const patch =
            typeof conflictServerPatch === "string"
              ? { fullName: conflictServerPatch }
              : (conflictServerPatch ?? {});
          rows[idx] = {
            ...rows[idx],
            ...patch,
            version: String(Number(rows[idx].version) + 1),
          };
          conflictServerPatch = null;
          return route.fulfill({
            status: 409,
            json: { detail: "Profile changed; reload before editing." },
          });
        }
        if (String(body.version) !== String(rows[idx].version)) {
          return route.fulfill({ status: 409, json: { detail: "Profile changed; reload before editing." } });
        }
        const updated = {
          ...rows[idx],
          fullName: body.fullName,
          email: body.email,
          phone: body.phone,
          address: body.address,
          gender: body.gender ?? null,
          birthday: body.birthday ?? null,
          role: body.role,
          salary: String(body.salary),
          avatarMediaId: body.avatarMediaId ?? null,
          avatarUrl: body.avatarMediaId ? "/images/story-barista.jpg" : null,
          version: String(Number(rows[idx].version) + 1),
        };
        rows[idx] = updated;
        if (forceUpdateLostAckOnce) {
          forceUpdateLostAckOnce = false;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{\"broken-json",
          });
        }
        return route.fulfill({ status: 200, json: updated });
      }
      if (request.method() === "DELETE") {
        expect(request.headers()["x-csrf-token"]).toBe("staff-csrf-token");
        deletes += 1;
        if (targetId === SELF_ADMIN.id) {
          return route.fulfill({ status: 409, json: { detail: "Không thể tự xóa tài khoản đang đăng nhập." } });
        }
        if (rows[idx].role === "ADMIN") {
          return route.fulfill({ status: 400, json: { detail: "Không được phép xóa tài khoản Quản trị viên." } });
        }
        rows[idx] = { ...rows[idx], status: "INACTIVE" };
        return route.fulfill({ status: 204 });
      }
    }

    return route.fulfill({ status: 404, json: {} });
  });

  return {
    getStats: () => ({ uploads, creates, updates, deletes, searchQueries, rows }),
    setExpectedToken: val => {
      activeToken = val;
    },
    setListError: val => {
      forceListError = val;
    },
    setDetailErrorOnce: val => {
      forceDetailErrorOnce = val;
    },
    setUploadErrorOnce: val => {
      forceUploadErrorOnce = val;
    },
    setCreateConflictOnce: val => {
      forceCreateConflictOnce = val;
    },
    setCreateLostAckOnce: val => {
      forceCreateLostAckOnce = val;
    },
    setUpdateConflictOnce: (val, nextServerPatch = null) => {
      forceUpdateConflictOnce = val;
      conflictServerPatch = nextServerPatch;
    },
    setUpdateLostAckOnce: val => {
      forceUpdateLostAckOnce = val;
    },
    setSlowUpdateGate: promise => {
      holdUpdatePromise = promise;
    },
  };
}

test.describe("DT2-10 Quản lý nhân viên (HTTP Mock)", () => {
  test("chặn STAFF và CUSTOMER trước khi gọi API nhân sự", async ({ page }) => {
    for (const user of [STAFF_USER, { ...STAFF_USER, id: "9", role: "CUSTOMER" }]) {
      await signInAs(page, user);
      const staffCalls = [];
      page.on("request", req => {
        if (new URL(req.url()).pathname.startsWith("/api/v1/staff")) staffCalls.push(req.url());
      });

      await page.goto("http://127.0.0.1:15174/#admin-staff");
      if (user.role === "STAFF") await expect(page).toHaveURL(/#staff$/);
      else await expect(page.getByRole("alert")).toContainText("Chỉ Quản trị viên");
      expect(staffCalls).toEqual([]);
      await page.goto("about:blank");
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("chặn khách chưa đăng nhập trước khi gọi API nhân sự", async ({ page }) => {
    await page.route("**/api/v1/home/account", route => route.fulfill({ status: 401, json: {} }));
    await page.route("**/api/v1/home/highlights", route => route.fulfill({ json: { newest: [], mostOrdered: [] } }));
    const anonCalls = [];
    page.on("request", req => {
      if (new URL(req.url()).pathname.startsWith("/api/v1/staff")) anonCalls.push(req.url());
    });
    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await expect(page.getByRole("alert")).toContainText("Chỉ Quản trị viên");
    await expect(page.getByRole("main").getByRole("link", { name: "Đăng nhập" })).toBeVisible();
    expect(anonCalls).toEqual([]);
  });

  test("Admin xem danh sách phân trang 10/trang, tìm kiếm OR, trạng thái error/retry/empty và responsive", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);
    mock.setListError(true);

    await page.goto("http://127.0.0.1:15174/#admin");
    await expect(page.getByRole("heading", { name: "Bảng Điều Khiển Quản Lý" })).toBeVisible();
    const drawer = page.getByRole("button", { name: "Mở menu quản trị" });
    if (await drawer.isVisible()) await drawer.click();
    await page.getByRole("navigation", { name: "Chức năng quản trị" }).getByRole("link", { name: "Nhân viên", exact: true }).click();

    // Error & retry state
    await expect(page.getByRole("alert")).toContainText("Máy chủ tạm thời không khả dụng");
    mock.setListError(false);
    await page.getByRole("button", { name: "Thử lại" }).click();

    // Pagination 10/page & 18-digit exact salary
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await expect(page.getByText("999.999.999.999.900.000 VNĐ")).toBeVisible();
    await expect(page.getByText("Hiển thị 1 – 10 / 14 nhân viên")).toBeVisible();

    // Removed bulk selection controls & single footer action
    await expect(page.getByRole("button", { name: "SỬA ĐÃ CHỌN", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "XÓA NHÂN VIÊN", exact: true })).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);

    // Responsive check (no horizontal overflow on body/document)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectFieldContrast(page.getByLabel("Tìm kiếm nhân viên"), ".mfilm-search-form", { placeholder: true });

    // Page 2
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(4);
    await expect(page.getByText("Hiển thị 11 – 14 / 14 nhân viên")).toBeVisible();

    // Single keyword OR search across username, fullName, phone + special char '%'
    await page.getByLabel("Tìm kiếm nhân viên").fill("staff_percent_%");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Trần Thu Hà !")).toBeVisible();

    await page.getByLabel("Tìm kiếm nhân viên").fill("0901000099");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Quản lý Thứ Hai")).toBeVisible();

    await page.getByLabel("Tìm kiếm nhân viên").fill("Quản trị viên Mẫu");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("admin_root")).toBeVisible();

    // Empty search state + Hiển thị tất cả
    await page.getByLabel("Tìm kiếm nhân viên").fill("khong_ton_tai_xyz");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Không tìm thấy nhân viên phù hợp" })).toBeVisible();
    await page.getByRole("button", { name: "Hiển thị tất cả" }).first().click();
    await expect(page.locator("tbody tr")).toHaveCount(10);

    // Accessibility audit on list view
    const listAxe = await new AxeBuilder({ page }).analyze();
    expect(listAxe.violations).toEqual([]);
  });

  test("thêm nhân viên mới: mặc định STAFF, validation, upload Cloudinary, retry khi lỗi và mở lại ảnh", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await expect(page.locator("tbody tr")).toHaveCount(10);

    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.getByRole("heading", { name: "Thêm nhân viên mới" })).toBeVisible();
    await expect(page.getByLabel("Vai trò")).toHaveValue("STAFF");

    // Contrast check on editor fields
    await expectFieldContrast(page.getByLabel(/Tên tài khoản/), ".staff-panel", { placeholder: true });

    // Submit empty form -> inline field errors without top red summary box, focuses first invalid field
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.locator(".staff-error-summary")).toHaveCount(0);
    await expect(page.getByText("Vui lòng kiểm tra lại thông tin đã nhập:")).toHaveCount(0);
    await expect(page.locator("#staff-error-username")).toContainText("Tên tài khoản không được để trống");
    await expect(page.getByLabel(/Tên tài khoản/)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel(/Tên tài khoản/)).toBeFocused();

    // Invalid username, future birthday & salary checks
    const maxBirthday = await page.getByLabel("Ngày sinh").getAttribute("max");
    expect(maxBirthday).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await page.getByLabel(/Tên tài khoản/).fill("9baduser");
    await page.getByLabel(/Họ và tên/).fill("Lê Minh Trí");
    await page.getByLabel(/Email/).fill("minhtri@example.invalid");
    await page.getByLabel(/Số điện thoại/).fill("Số điện thoại *");
    await page.getByLabel(/Địa chỉ/).fill("12 Bạch Đằng, Đà Nẵng");
    await page.getByLabel("Ngày sinh").fill("2222-11-11");
    await page.getByLabel(/Lương \(VNĐ\)/).fill("6500050");
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.locator("#staff-error-username")).toContainText("bắt đầu bằng chữ số");
    await expect(page.locator("#staff-error-phone")).toContainText("Số điện thoại không hợp lệ");
    await expect(page.locator("#staff-error-birthday")).toContainText("không được lớn hơn ngày hiện tại");
    await expect(page.locator("#staff-error-salary")).toContainText("bội số của 100.000 VNĐ");
    expect(mock.getStats().creates).toBe(0);

    await page.getByLabel(/Số điện thoại/).fill("0912345678");

    // Invalid file rejection (text file spoofed or invalid bytes)
    await page.getByLabel(/Ảnh đại diện/).setInputFiles({
      name: "bad.png",
      mimeType: "image/png",
      buffer: Buffer.from("not-a-png"),
    });
    await expect(page.locator("#staff-avatar-error")).toContainText("không giải mã được tệp ảnh");
    await page.getByRole("button", { name: "Bỏ tệp lỗi" }).click();

    // Valid inputs + valid PNG + upload failure retains draft
    await page.getByLabel(/Tên tài khoản/).fill("staff_leminhtri");
    await page.getByLabel(/Lương \(VNĐ\)/).fill("8500000");
    await page.getByLabel("Giới tính").selectOption("MALE");
    await page.getByLabel("Ngày sinh").fill("1999-09-09");
    const pngBuffer = await createPngBuffer(page);
    await page.getByLabel(/Ảnh đại diện/).setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toBeVisible();

    mock.setUploadErrorOnce(true);
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Cloudinary");
    expect(mock.getStats().creates).toBe(0);
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Lê Minh Trí");

    // Upload succeeds, create fails 409 (concurrent duplicate username), then retry reuses uploaded mediaId
    mock.setCreateConflictOnce(true);
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Username đã tồn tại");
    expect(mock.getStats().uploads).toBe(2);
    expect(mock.getStats().creates).toBe(1);

    await page.getByLabel(/Tên tài khoản/).fill("staff_leminhtri_2");
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã thêm nhân viên Lê Minh Trí" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Quên mật khẩu" })).toBeVisible();
    expect(mock.getStats().uploads).toBe(2);
    expect(mock.getStats().creates).toBe(2);

    // Search newly created user and reopen edit -> verify saved avatar & immutable username
    await page.getByLabel("Tìm kiếm nhân viên").fill("staff_leminhtri_2");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await page.getByRole("button", { name: "Sửa Lê Minh Trí" }).click();
    await expect(page.getByLabel(/Tên tài khoản/)).toHaveAttribute("readonly", "");
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toBeVisible();

    // Accessibility audit on editor
    const editorAxe = await new AxeBuilder({ page }).analyze();
    expect(editorAxe.violations).toEqual([]);

    // Dirty navigation guard & Back button
    await page.getByLabel(/Họ và tên/).fill("Bản nháp chưa lưu");
    const navDrawer = page.getByRole("button", { name: "Mở menu quản trị" });
    if (await navDrawer.isVisible()) await navDrawer.click();
    await page.getByRole("link", { name: /Tổng quan quản trị/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Rời trang đang chỉnh sửa?");
    await page.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
    await page.getByRole("button", { name: "← Quay lại danh sách" }).click();
    await page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" }).getByRole("button", { name: "Rời trang", exact: true }).click();
    await expect(page.getByRole("region", { name: "Danh sách nhân viên", exact: true })).toBeVisible();
    expect(mock.getStats().updates).toBe(0);
  });

  test("sửa nhân viên, xử lý 409 version, khóa hạ quyền ADMIN và xóa có xác nhận/hủy/chặn tự xóa", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await expect(page.locator("tbody tr")).toHaveCount(10);

    // Self-row and ADMIN row delete buttons are disabled
    await expect(page.getByRole("button", { name: `Xóa ${SELF_ADMIN.fullName}` })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Xóa Quản lý Thứ Hai" })).toBeDisabled();
    expect(mock.getStats().deletes).toBe(0);

    // Editing ADMIN keeps role select disabled (cannot demote)
    await page.getByRole("button", { name: "Sửa Quản lý Thứ Hai" }).click();
    await expect(page.getByLabel("Vai trò")).toBeDisabled();
    await page.getByRole("button", { name: "← Quay lại danh sách" }).click();

    // Editing STAFF with 409 stale version (Admin A edits name, Admin B updates salary on server) -> controlled merge -> save
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();
    await page.getByLabel(/Họ và tên/).fill("Trần Thu Hà Đã Sửa");
    mock.setUpdateConflictOnce(true, { salary: "9000000" });
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Profile changed");
    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await expect(page.getByRole("button", { name: "LƯU THAY ĐỔI" })).toBeDisabled();
    await expect(page.locator(".staff-conflict-panel")).toContainText("9.000.000 VNĐ");
    await page.getByRole("button", { name: "Hợp nhất lên phiên bản 2" }).click();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Trần Thu Hà Đã Sửa");
    await expect(page.getByLabel(/Lương \(VNĐ\)/)).toHaveValue("9000000");
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật nhân viên" })).toBeVisible();
    const updatedRow3 = mock.getStats().rows.find(r => r.id === "3");
    expect(updatedRow3.salary).toBe("9000000");
    expect(updatedRow3.version).toBe("3");

    // Delete cancel preserves data (no DELETE sent)
    const deleteBtn = page.getByRole("button", { name: "Xóa Trần Thu Hà Đã Sửa" });
    await deleteBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Ngừng hoạt động");
    const dialogAxe = await new AxeBuilder({ page }).include("dialog[open]").analyze();
    expect(dialogAxe.violations).toEqual([]);

    await dialog.getByRole("button", { name: "Hủy" }).click();
    await expect(dialog).toBeHidden();
    await expect(deleteBtn).toBeFocused();
    expect(mock.getStats().deletes).toBe(0);
    await expect(page.getByText("Trần Thu Hà Đã Sửa")).toBeVisible();

    // Confirm delete removes from active list (table body)
    await deleteBtn.click();
    await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Ngừng hoạt động" })).toBeVisible();
    expect(mock.getStats().deletes).toBe(1);
    await expect(page.locator("tbody").getByText("Trần Thu Hà Đã Sửa")).toHaveCount(0);

    // Removing an existing avatar on edit sends avatarMediaId: null
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    const pngBuffer = await createPngBuffer(page);
    await page.getByLabel(/Ảnh đại diện/).setInputFiles({
      name: "emp4.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật nhân viên" })).toBeVisible();
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toBeVisible();
    await page.getByRole("button", { name: "Bỏ ảnh" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toHaveCount(0);
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật nhân viên" })).toBeVisible();
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toHaveCount(0);
    await page.getByRole("button", { name: "← Quay lại danh sách" }).click();
  });

  test("xóa nhân viên cuối ở trang 2 tự lùi về trang 1 và API trả 403 hiển thị từ chối", async ({ page }) => {
    await signInAs(page, SELF_ADMIN);
    const elevenRows = makeDataset().slice(0, 11);
    setupStaffMock(page, elevenRows);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await expect(page.getByText("Hiển thị 1 – 10 / 11 nhân viên")).toBeVisible();
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Hiển thị 11 – 11 / 11 nhân viên")).toBeVisible();

    await page.getByRole("button", { name: /Xóa Nhân viên Tổng hợp/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(page.getByText("Hiển thị 1 – 10 / 10 nhân viên")).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(10);

    // Server returns 403 on next list load (e.g. role demoted on backend)
    await page.unroute("**/api/v1/staff**");
    await page.route("**/api/v1/staff**", route =>
      route.fulfill({ status: 403, json: { detail: "Bạn không có quyền quản lý nhân viên." } }),
    );
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Bạn không có quyền quản lý nhân viên");
    await expect(page.locator("tbody tr")).toHaveCount(0);
  });

  test("409 -> GET 503 giữ nguyên draft/ảnh và lỗi trong editor -> retry GET 200 -> giữ hoặc áp dụng bản máy chủ", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();

    await page.getByLabel(/Họ và tên/).fill("Trần Thu Hà Bản Nháp");
    const pngBuffer = await createPngBuffer(page);
    await page.getByLabel(/Ảnh đại diện/).setInputFiles({
      name: "draft-avatar.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    await expect(page.getByText("Tệp mới: draft-avatar.png")).toBeVisible();

    // First PUT returns 409 (server bumped both fullName & phone); first GET reload returns 503
    mock.setUpdateConflictOnce(true, { fullName: "Trần Thu Hà (Bản mới trên server)", phone: "0909998888" });
    mock.setDetailErrorOnce(true);
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Profile changed");

    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await expect(page.getByRole("heading", { name: "Cập nhật thông tin nhân viên" })).toBeVisible();
    await expect(page.getByRole("alert").last()).toContainText("HTTP 503");
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Trần Thu Hà Bản Nháp");
    await expect(page.getByText("Tệp mới: draft-avatar.png")).toBeVisible();

    // Retry GET succeeds 200: Save locked, diff shows phone & two-way name conflict, merge disabled until choice
    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Trần Thu Hà Bản Nháp");
    await expect(page.getByText("Tệp mới: draft-avatar.png")).toBeVisible();
    await expect(page.getByRole("button", { name: "LƯU THAY ĐỔI" })).toBeDisabled();
    await expect(page.locator(".staff-conflict-panel")).toContainText("0909998888");
    await expect(page.getByRole("button", { name: "Hợp nhất lên phiên bản 2" })).toBeDisabled();

    const conflictAxe = await new AxeBuilder({ page }).include(".staff-conflict-panel").analyze();
    expect(conflictAxe.violations).toEqual([]);

    await page.getByRole("button", { name: "Áp dụng toàn bộ dữ liệu máy chủ mới" }).click();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Trần Thu Hà (Bản mới trên server)");
    await expect(page.getByLabel(/Số điện thoại/)).toHaveValue("0909998888");
    await expect(page.getByText("Tệp mới: draft-avatar.png")).toHaveCount(0);
  });

  test("POST và PUT mất ACK khóa gửi lại để chống trùng và đối soát kết quả thật trên máy chủ", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await page.getByRole("button", { name: "Thêm nhân viên" }).click();
    await page.getByLabel(/Tên tài khoản/).fill("staff_lost_ack");
    await page.getByLabel(/Họ và tên/).fill("Lê Mất Phản Hồi");
    await page.getByLabel(/Email/).fill("lostack@example.invalid");
    await page.getByLabel(/Số điện thoại/).fill("0907778889");
    await page.getByLabel(/Địa chỉ/).fill("Đà Nẵng");
    await page.getByLabel(/Lương \(VNĐ\)/).fill("7200000");

    mock.setCreateLostAckOnce(true);
    await page.getByRole("button", { name: "THÊM NHÂN VIÊN" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Kiểm tra kết quả lưu");
    await expect(page.getByRole("button", { name: "THÊM NHÂN VIÊN" })).toBeDisabled();
    await expect(page.getByLabel(/Họ và tên/)).toBeDisabled();
    expect(mock.getStats().creates).toBe(1);

    await page.getByRole("button", { name: "Kiểm tra kết quả lưu" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã xác nhận thêm mới Lê Mất Phản Hồi" })).toBeVisible();
    expect(mock.getStats().creates).toBe(1);

    // PUT lost ACK (broken JSON after commit) -> lock retry -> reconcile verifies version+1 & fields
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();
    await page.getByLabel(/Họ và tên/).fill("Trần Thu Hà Mất ACK");
    mock.setUpdateLostAckOnce(true);
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("button", { name: "LƯU THAY ĐỔI" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Kiểm tra kết quả lưu" })).toBeVisible();
    expect(mock.getStats().updates).toBe(1);

    await page.getByRole("button", { name: "Kiểm tra kết quả lưu" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã xác nhận cập nhật Trần Thu Hà Mất ACK" })).toBeVisible();
    expect(mock.getStats().updates).toBe(1);
  });

  test("403 khi mở editor: CSRF 403 ẩn PII tạm thời rồi giữ draft cho ADMIN, thu hồi quyền thoát editor, và bỏ qua 401/403 trễ phiên cũ", async ({
    page,
  }) => {
    let activeAccount = { ...SELF_ADMIN };
    let holdRecheck = null;

    await page.addInitScript(() => {
      sessionStorage.setItem("smart_cafe_token", "fixture-staff-token");
    });
    await page.route("**/api/v1/auth/me", route =>
      route.fulfill({ json: { ...activeAccount, fullName: activeAccount.fullName } }),
    );
    await page.route("**/api/v1/home/account", async route => {
      if (holdRecheck) await holdRecheck;
      await route.fulfill({ json: activeAccount });
    });
    await page.route("**/api/v1/home/notifications", route =>
      route.fulfill({ json: { recipientId: activeAccount.id, items: [] } }),
    );
    await page.route("**/api/v1/home/highlights", route =>
      route.fulfill({ json: { newest: [], mostOrdered: [] } }),
    );

    setupStaffMock(page);
    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();
    await page.getByLabel(/Họ và tên/).fill("Draft Qua CSRF 403");

    // 1) Transient CSRF 403 on PUT -> recheck pauses & hides PII in DOM, then restores draft once ADMIN confirmed
    let releaseRecheck;
    holdRecheck = new Promise(resolve => {
      releaseRecheck = resolve;
    });
    await page.route("**/api/v1/staff/3", route => {
      if (route.request().method() === "PUT") {
        return route.fulfill({ status: 403, json: { detail: "Thiếu mã CSRF hợp lệ." } });
      }
      return route.fallback();
    });

    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("heading", { name: /Đang xác minh quyền quản trị/ })).toBeVisible();
    await expect(page.locator("#staff-field-email")).toHaveCount(0);
    await expect(page.getByText("thuha@example.invalid")).toHaveCount(0);
    await expect(page.getByText("0908887766")).toHaveCount(0);
    await expect(page.getByText("7500000")).toHaveCount(0);

    holdRecheck = null;
    releaseRecheck();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Draft Qua CSRF 403");
    await expect(page.getByRole("alert").last()).toContainText("CSRF");

    // 2) True role demotion ADMIN -> STAFF -> 403 triggers recheck and permanently leaves editor without PII
    activeAccount = { ...SELF_ADMIN, role: "STAFF" };
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page).toHaveURL(/#staff$/);
    await expect(page.locator("#staff-field-email")).toHaveCount(0);
    await expect(page.getByText("thuha@example.invalid")).toHaveCount(0);
    await expect(page.getByText("Draft Qua CSRF 403")).toHaveCount(0);

    // 3) Stale late 401/403 from Session 1 ignored after Session 2 swaps in before cleanup
    await page.goto("about:blank");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const secondAdmin = { ...SELF_ADMIN, id: "9007199254740993", username: "admin_second", fullName: "Quản lý Thứ Hai", name: "Quản lý Thứ Hai" };
    let session2Ready = false;
    await page.route("**/api/v1/auth/me", route => {
      const authHeader = route.request().headers().authorization;
      const user = authHeader === "Bearer token-session-2" ? secondAdmin : SELF_ADMIN;
      return route.fulfill({ json: { ...user, fullName: user.fullName } });
    });
    await page.route("**/api/v1/home/notifications", route =>
      route.fulfill({ json: { recipientId: session2Ready ? secondAdmin.id : SELF_ADMIN.id, items: [] } }),
    );
    await page.route("**/api/v1/home/highlights", route =>
      route.fulfill({ json: { newest: [], mostOrdered: [] } }),
    );
    const mock2 = setupStaffMock(page, makeDataset(), { expectedToken: null });
    let session3AccountChecks = 0;
    await page.route("**/api/v1/home/account", route => {
      const authHeader = route.request().headers().authorization;
      if (authHeader === "Bearer token-session-3") session3AccountChecks += 1;
      const user = authHeader === "Bearer token-session-2" ? secondAdmin : SELF_ADMIN;
      return route.fulfill({ json: user });
    });
    await page.goto("http://127.0.0.1:15174/#login");
    await page.evaluate(() => {
      sessionStorage.setItem("smart_cafe_token", "token-session-1");
      window.dispatchEvent(new CustomEvent("smart-cafe-auth-change"));
      window.location.hash = "#admin-staff";
    });
    await expect(page.locator("tbody tr")).toHaveCount(10);

    // Wrap fetch so Session 1 search holds a 401 and Session 2 search holds a 403
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      let hold401Resolve;
      let hold403Resolve;
      const p401 = new Promise(resolve => {
        hold401Resolve = resolve;
      });
      const p403 = new Promise(resolve => {
        hold403Resolve = resolve;
      });
      window.__releaseSession1As401 = () =>
        hold401Resolve(new Response(JSON.stringify({ detail: "Expired" }), { status: 401 }));
      window.__releaseSession2As403 = () =>
        hold403Resolve(new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403 }));
      window.fetch = function wrapped(input, init) {
        const url = typeof input === "string" ? input : input.url;
        if (url.includes("keyword=stale401")) return p401;
        if (url.includes("keyword=stale403")) return p403;
        return originalFetch.call(this, input, init);
      };
    });

    // 3a) Late 401 from Session 1 ignored after Session 2 swaps in
    await page.getByLabel("Tìm kiếm nhân viên").fill("stale401");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    session2Ready = true;
    await page.evaluate(() => {
      sessionStorage.setItem("smart_cafe_token", "token-session-2");
      window.dispatchEvent(new CustomEvent("smart-cafe-auth-change"));
    });
    await expect(page.getByRole("button", { name: `Tài khoản ${secondAdmin.name}` })).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await page.evaluate(() => window.__releaseSession1As401());
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await expect(page.getByRole("button", { name: `Tài khoản ${secondAdmin.name}` })).toBeVisible();

    // 3b) Late 403 from Session 2 ignored after Session 3 swaps in (no spurious recheck)
    await page.getByLabel("Tìm kiếm nhân viên").fill("stale403");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    session2Ready = false;
    await page.evaluate(() => {
      sessionStorage.setItem("smart_cafe_token", "token-session-3");
      window.dispatchEvent(new CustomEvent("smart-cafe-auth-change"));
    });
    await expect(page.getByRole("button", { name: `Tài khoản ${SELF_ADMIN.name}` })).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(10);
    const checksBeforeLate403 = session3AccountChecks;
    await page.evaluate(() => window.__releaseSession2As403());
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await expect(page.getByRole("button", { name: `Tài khoản ${SELF_ADMIN.name}` })).toBeVisible();
    expect(session3AccountChecks).toBe(checksBeforeLate403);
    expect(mock2.getStats().rows.length).toBe(14);
  });

  test("click lại mục sidebar Danh sách nhân viên hỏi xác nhận khi dirty và khóa khi đang PUT", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();
    await page.getByLabel(/Họ và tên/).fill("Bản nháp sidebar");

    // 1) Click active sidebar item while dirty -> LeaveProfileDialog -> cancel keeps draft
    const sidebarLink = page.getByRole("navigation", { name: "Chức năng quản trị" }).getByRole("link", {
      name: "Nhân viên", exact: true,
    });
    const clickSidebar = async () => {
      const drawer = page.getByRole("button", { name: "Mở menu quản trị" });
      if (await drawer.isVisible()) await drawer.click();
      await sidebarLink.click();
    };
    await clickSidebar();
    await expect(page.getByRole("dialog")).toContainText("Rời trang đang chỉnh sửa?");
    await page.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Bản nháp sidebar");
    expect(mock.getStats().updates).toBe(0);

    // 2) While slow PUT is in flight -> clicking sidebar item does NOT close editor or open leave dialog
    let releasePut;
    mock.setSlowUpdateGate(new Promise(resolve => {
      releasePut = resolve;
    }));
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đang lưu thông tin nhân viên" })).toBeVisible();
    await clickSidebar();
    await expect(page.getByRole("heading", { name: "Cập nhật thông tin nhân viên" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    mock.setSlowUpdateGate(null);
    releasePut();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật nhân viên" })).toBeVisible();
    expect(mock.getStats().updates).toBe(1);

    // 3) Dirty edit -> click sidebar item -> confirm leave returns to list without saving
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    await page.getByLabel(/Họ và tên/).fill("Nháp bỏ đi");
    await clickSidebar();
    await expect(page.getByRole("dialog")).toContainText("Rời trang đang chỉnh sửa?");
    await page.getByRole("button", { name: "Rời trang" }).click();
    await expect(page.getByRole("region", { name: "Danh sách nhân viên", exact: true })).toBeVisible();
    expect(mock.getStats().updates).toBe(1);
  });

  test("409 đối soát 2 chiều, giữ version gốc đến khi chọn hợp nhất và xử lý xung đột nối tiếp v2 -> v3", async ({
    page,
  }) => {
    await signInAs(page, SELF_ADMIN);
    const mock = setupStaffMock(page);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();

    // Admin A edits fullName (two-way conflict) + phone (local-only); Server edits fullName + salary -> v2
    await page.getByLabel(/Họ và tên/).fill("Ten Nhap A");
    await page.getByLabel(/Số điện thoại/).fill("0901112233");
    mock.setUpdateConflictOnce(true, { fullName: "Ten Server B", salary: "8800000" });
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Profile changed");

    // Reload v2: Save stays locked, Merge stays disabled until conflicting fullName is explicitly chosen
    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    const panel = page.locator(".staff-conflict-panel");
    await expect(panel).toContainText("8.800.000 VNĐ");
    await expect(panel).toContainText("0901112233");
    await expect(page.getByRole("button", { name: "LƯU THAY ĐỔI" })).toBeDisabled();
    const mergeV2Btn = page.getByRole("button", { name: "Hợp nhất lên phiên bản 2" });
    await expect(mergeV2Btn).toBeDisabled();

    // Choose explicit local value for two-way conflicting fullName -> rebase to v2
    await panel.getByLabel(/Giữ giá trị bản nháp: Ten Nhap A/).check();
    await expect(mergeV2Btn).toBeEnabled();
    await mergeV2Btn.click();

    // Form now merges server salary 8800000 while keeping fullName Ten Nhap A & phone 0901112233
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue("Ten Nhap A");
    await expect(page.getByLabel(/Số điện thoại/)).toHaveValue("0901112233");
    await expect(page.getByLabel(/Lương \(VNĐ\)/)).toHaveValue("8800000");

    // Inject second concurrent update on v2 -> v3 (server updates address) before saving
    mock.setUpdateConflictOnce(true, { address: "Đà Nẵng Mới v3" });
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Profile changed");

    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await expect(page.locator(".staff-conflict-panel")).toContainText("Đà Nẵng Mới v3");
    await page.getByRole("button", { name: "Hợp nhất lên phiên bản 3" }).click();

    await expect(page.getByLabel(/Địa chỉ/)).toHaveValue("Đà Nẵng Mới v3");
    await expect(page.getByLabel(/Lương \(VNĐ\)/)).toHaveValue("8800000");
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật nhân viên Ten Nhap A" })).toBeVisible();

    const finalRow = mock.getStats().rows.find(r => r.id === "3");
    expect(finalRow.fullName).toBe("Ten Nhap A");
    expect(finalRow.phone).toBe("0901112233");
    expect(finalRow.salary).toBe("8800000");
    expect(finalRow.address).toBe("Đà Nẵng Mới v3");
    expect(finalRow.version).toBe("4");

    // Verify canceling during conflict review leaves server record completely untouched
    await page.getByRole("button", { name: "Sửa Ten Nhap A" }).click();
    await page.getByLabel(/Họ và tên/).fill("Nháp Sắp Hủy");
    mock.setUpdateConflictOnce(true, { phone: "0905556666" });
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await expect(page.getByRole("button", { name: "LƯU THAY ĐỔI" })).toBeDisabled();
    await page.getByRole("button", { name: "Hủy" }).click();
    await page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" }).getByRole("button", { name: "Rời trang", exact: true }).click();
    await expect(page.getByRole("region", { name: "Danh sách nhân viên", exact: true })).toBeVisible();
    expect(mock.getStats().rows.find(r => r.id === "3").fullName).toBe("Ten Nhap A");
    expect(mock.getStats().rows.find(r => r.id === "3").phone).toBe("0905556666");
  });
});
