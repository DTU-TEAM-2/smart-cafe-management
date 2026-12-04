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

function setupStaffMock(page, initialRows = makeDataset()) {
  let rows = initialRows.map(r => ({ ...r }));
  let nextId = 100;
  let nextMediaId = 800;
  let uploads = 0;
  let creates = 0;
  let updates = 0;
  let deletes = 0;
  const searchQueries = [];
  let forceListError = false;
  let forceUploadErrorOnce = false;
  let forceCreateConflictOnce = false;
  let forceUpdateConflictOnce = false;

  page.route("**/api/v1/staff**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    expect(request.headers().authorization).toBe("Bearer fixture-staff-token");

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

      const active = rows.filter(r => r.status === "ACTIVE");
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
        return route.fulfill({ json: rows[idx] });
      }
      if (request.method() === "PUT") {
        expect(request.headers()["x-csrf-token"]).toBe("staff-csrf-token");
        updates += 1;
        const body = request.postDataJSON();
        expect(body.username).toBeUndefined();
        if (forceUpdateConflictOnce) {
          forceUpdateConflictOnce = false;
          rows[idx] = { ...rows[idx], version: String(Number(rows[idx].version) + 1) };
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
    setListError: val => {
      forceListError = val;
    },
    setUploadErrorOnce: val => {
      forceUploadErrorOnce = val;
    },
    setCreateConflictOnce: val => {
      forceCreateConflictOnce = val;
    },
    setUpdateConflictOnce: val => {
      forceUpdateConflictOnce = val;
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
      await expect(page.getByRole("heading", { name: "Quản lý nhân viên" })).toBeVisible();
      await expect(page.getByRole("alert")).toContainText("Chỉ Quản trị viên (ADMIN)");
      await expect(page.getByRole("main").getByRole("link", { name: "Về trang chủ" })).toBeVisible();
      expect(staffCalls).toEqual([]);
      await page.unrouteAll();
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
    await expect(page.getByRole("alert")).toContainText("Chỉ Quản trị viên (ADMIN)");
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
    await page.getByRole("link", { name: "Mở quản lý nhân viên" }).click();

    // Error & retry state
    await expect(page.getByRole("alert")).toContainText("Máy chủ tạm thời không khả dụng");
    mock.setListError(false);
    await page.getByRole("button", { name: "Thử lại" }).click();

    // Pagination 10/page & 18-digit exact salary
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await expect(page.getByText("999.999.999.999.900.000 VNĐ")).toBeVisible();
    await expect(page.getByText("Hiển thị 10 / 14 nhân viên · Trang 1/2")).toBeVisible();

    // Removed bulk selection controls & single footer action
    await expect(page.getByRole("button", { name: "SỬA ĐÃ CHỌN", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "XÓA NHÂN VIÊN", exact: true })).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);

    // Responsive check (no horizontal overflow on body/document)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectFieldContrast(page.getByLabel("Tìm kiếm nhân viên"), ".staff-search-form", { placeholder: true });

    // Page 2
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(4);
    await expect(page.getByText("Hiển thị 4 / 14 nhân viên · Trang 2/2")).toBeVisible();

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
    const listAxe = await new AxeBuilder({ page }).include(".staff-sidebar").include(".staff-content").analyze();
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
    await expect(page.locator("#staff-error-username")).toContainText("Username không được để trống");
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
    await expect(page.locator("#staff-avatar-error")).toContainText("Không đọc được ảnh");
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
    const editorAxe = await new AxeBuilder({ page }).include(".staff-sidebar").include(".staff-content").analyze();
    expect(editorAxe.violations).toEqual([]);

    // Dirty navigation guard & Back button
    await page.getByLabel(/Họ và tên/).fill("Bản nháp chưa lưu");
    await page.getByRole("link", { name: "Tổng quan quản trị" }).click();
    await expect(page.getByRole("dialog")).toContainText("Rời trang đang chỉnh sửa?");
    await page.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
    await page.getByRole("button", { name: "← Quay lại danh sách" }).click();
    await expect(page.getByRole("heading", { name: "Danh sách nhân viên", level: 2 })).toBeVisible();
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

    // Editing STAFF with 409 stale version -> reload -> save
    await page.getByRole("button", { name: "Sửa Trần Thu Hà !" }).click();
    await page.getByLabel(/Họ và tên/).fill("Trần Thu Hà Đã Sửa");
    mock.setUpdateConflictOnce(true);
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Profile changed");
    await page.getByRole("button", { name: "Tải lại dữ liệu mới nhất" }).click();
    await page.getByLabel(/Họ và tên/).fill("Trần Thu Hà Đã Sửa");
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật thông tin nhân viên" })).toBeVisible();

    // Delete cancel preserves data (no DELETE sent)
    const deleteBtn = page.getByRole("button", { name: "Xóa Trần Thu Hà Đã Sửa" });
    await deleteBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Ngừng hoạt động (INACTIVE)");
    const dialogAxe = await new AxeBuilder({ page }).include(".staff-dialog").analyze();
    expect(dialogAxe.violations).toEqual([]);

    await dialog.getByRole("button", { name: "Hủy" }).click();
    await expect(dialog).toBeHidden();
    await expect(deleteBtn).toBeFocused();
    expect(mock.getStats().deletes).toBe(0);
    await expect(page.getByText("Trần Thu Hà Đã Sửa")).toBeVisible();

    // Confirm delete removes from active list (table body)
    await deleteBtn.click();
    await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Ngừng hoạt động (INACTIVE)" })).toBeVisible();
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
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật thông tin nhân viên" })).toBeVisible();
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toBeVisible();
    await page.getByRole("button", { name: "Bỏ ảnh" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toHaveCount(0);
    await page.getByRole("button", { name: "LƯU THAY ĐỔI" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Đã cập nhật thông tin nhân viên" })).toBeVisible();
    await page.getByRole("button", { name: "Sửa Nhân viên Tổng hợp 4" }).click();
    await expect(page.getByAltText("Xem trước ảnh đại diện nhân viên")).toHaveCount(0);
    await page.getByRole("button", { name: "← Quay lại danh sách" }).click();
  });

  test("xóa nhân viên cuối ở trang 2 tự lùi về trang 1 và API trả 403 hiển thị từ chối", async ({ page }) => {
    await signInAs(page, SELF_ADMIN);
    const elevenRows = makeDataset().slice(0, 11);
    setupStaffMock(page, elevenRows);

    await page.goto("http://127.0.0.1:15174/#admin-staff");
    await expect(page.getByText("Hiển thị 10 / 11 nhân viên · Trang 1/2")).toBeVisible();
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Hiển thị 1 / 11 nhân viên · Trang 2/2")).toBeVisible();

    await page.getByRole("button", { name: /Xóa Nhân viên Tổng hợp/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(page.getByText("Hiển thị 10 / 10 nhân viên · Trang 1/1")).toBeVisible();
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
});
