import { expect, test } from "@playwright/test";

const tableFixture = { id: "101", code: "TB001", name: "Bàn TB001", state: "Tốt", status: "ACTIVE", empty: true, version: 0 };

test("table search includes records past the first API page", async ({ page }) => {
  await signIn(page);
  const rows = Array.from({ length: 101 }, (_, index) => {
    const code = `TB${String(index + 1).padStart(3, "0")}`;
    return { ...tableFixture, id: String(index + 1), code, name: `Bàn ${code}` };
  });
  await page.route("**/api/v1/admin/tables?*", route => {
    const params = new URL(route.request().url()).searchParams;
    const size = Number(params.get("size"));
    const index = Number(params.get("page"));
    return route.fulfill({ json: { items: rows.slice(index * size, (index + 1) * size), total: rows.length, page: index, size } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await page.getByRole("searchbox", { name: /Tìm mã bàn/ }).fill("TB101");
  await expect(page.getByRole("button", { name: "Sửa bàn TB101", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sửa bàn TB001", exact: true })).toHaveCount(0);
});

test("conflicting edits keep the original version until reload discards the draft", async ({ page }) => {
  await signIn(page);
  let row = { ...tableFixture };
  const versions = [];
  await page.route("**/api/v1/admin/tables**", async route => {
    if (route.request().method() === "PATCH") {
      versions.push(route.request().postDataJSON().expectedVersion);
      row = { ...row, version: 1 };
      return route.fulfill({ status: 409, json: { detail: "Thông tin bàn đã thay đổi. Vui lòng tải lại." } });
    }
    return route.fulfill({ json: { items: [row], total: 1, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await page.getByRole("button", { name: "Sửa bàn TB001", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).selectOption("Lỗi");
  const save = page.getByRole("button", { name: "Lưu thay đổi", exact: true });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Thông tin bàn đã thay đổi");
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => versions.length).toBe(2);
  expect(versions).toEqual([0, 0]);
  await page.getByRole("dialog").getByRole("button", { name: "Tải lại danh sách", exact: true }).click();
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Lỗi");
  await page.getByRole("dialog").getByRole("button", { name: "Tải lại danh sách", exact: true }).click();
  await guard.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await page.getByRole("button", { name: "Sửa bàn TB001", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Tốt");
});

for (const response of ["dropped", "null", "wrong-code"]) {
test(`an uncertain create (${response}) requires a read before another write`, async ({ page }) => {
  await signIn(page);
  let posts = 0;
  let rows = [];
  await page.route("**/api/v1/admin/tables**", async route => {
    if (route.request().method() === "POST") {
      posts++;
      rows = [{ ...tableFixture }];
      if (response === "dropped") return route.abort("failed");
      return route.fulfill({ status: 201, body: JSON.stringify(response === "null" ? null : { ...rows[0], code: "TB999" }), contentType: "application/json" });
    }
    return route.fulfill({ json: { items: rows, total: rows.length, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  await page.getByLabel("Mã bàn *", { exact: true }).fill("TB001");
  await page.getByLabel("Tình trạng *", { exact: true }).selectOption("Tốt");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("tải lại");
  await expect(page.getByRole("button", { name: "Lưu bàn mới", exact: true })).toBeDisabled();
  await page.getByRole("dialog").getByRole("button", { name: "Tải lại danh sách", exact: true }).click();
  await page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" }).getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sửa bàn TB001", exact: true })).toBeEnabled();
  expect(posts).toBe(1);
});
}

test("busy delete ignores Escape and an uncertain delete cannot be submitted twice", async ({ page }) => {
  await signIn(page);
  let rows = [{ ...tableFixture }];
  let deletes = 0;
  let release;
  let started;
  const pending = new Promise(resolve => { release = resolve; });
  const seen = new Promise(resolve => { started = resolve; });
  await page.route("**/api/v1/admin/tables**", async route => {
    if (route.request().method() === "DELETE") {
      deletes++; started();
      await pending;
      rows = [];
      return route.fulfill({ status: 503, json: { detail: "Unknown result" } });
    }
    return route.fulfill({ json: { items: rows, total: rows.length, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await expect(page.getByText("Xem trạng thái bị giới hạn theo quyền", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Xóa bàn TB001", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Xóa bàn TB001?" });
  await dialog.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await seen;
  await expect(dialog.getByRole("button", { name: "Hủy xóa", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog.getByRole("alert")).toContainText("tải lại");
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa", exact: true })).toBeDisabled();
  const cancel = dialog.getByRole("button", { name: "Hủy xóa", exact: true });
  await cancel.focus();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Đóng", exact: true })).toBeFocused();
  await cancel.click();
  await page.getByRole("button", { name: "Tải lại danh sách", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào.", exact: true })).toBeVisible();
  expect(deletes).toBe(1);
});

test("a failed list read offers retry without showing a successful empty list", async ({ page }) => {
  await signIn(page);
  let reads = 0;
  await page.route("**/api/v1/admin/tables**", route => {
    reads++;
    return reads === 1
      ? route.fulfill({ status: 503, json: { detail: "Database unavailable" } })
      : route.fulfill({ json: { items: [], total: 0, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await expect(page.getByRole("alert")).toContainText("Database unavailable");
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào.", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Tải lại danh sách", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào.", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm bàn mới", exact: true })).toBeEnabled();
  expect(reads).toBe(2);
});

async function signIn(page, role = "ADMIN") {
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "fixture-table-token"));
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { id: "1", username: "fixture", fullName: "Fixture", role } }));
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: { id: "1", username: "fixture", name: "Fixture", role } }));
  await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: "1", items: [] } }));
}

test("production keeps SRS messages and blocks invalid actions before any write", async ({ page }) => {
  await signIn(page);
  const methods = [];
  await page.route("**/api/v1/admin/tables**", route => {
    methods.push(route.request().method());
    return route.fulfill({ json: { items: [], total: 0, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await expect(page.getByRole("button", { name: /^(Sửa|Xóa) bàn/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Vui lòng nhập mã bàn" })).toBeVisible();
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await page.getByRole("searchbox").fill("missing");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByText("Không tìm thấy bàn phù hợp.", { exact: true })).toBeVisible();
  expect(methods.every(method => method === "GET")).toBe(true);
});

test("production denies STAFF without requesting table management data", async ({ page }) => {
  await signIn(page, "STAFF");
  let calls = 0;
  await page.route("**/api/v1/admin/tables**", route => { calls++; return route.fulfill({ status: 403, json: {} }); });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await expect(page).toHaveURL(/#staff$/);
  expect(calls).toBe(0);
});

test("existing UI loads, persists, searches and reports server conflicts", async ({ page }) => {
  await signIn(page);
  let rows = [];
  let conflict = false;
  await page.route("**/api/v1/admin/tables**", async route => {
    const request = route.request(); const url = new URL(request.url());
    expect(request.headers().authorization).toBe("Bearer fixture-table-token");
    if (request.method() === "POST") {
      expect(request.postDataJSON()).toEqual({ code: "TB001", state: "Tốt" });
      rows = [{ id: "101", code: "TB001", name: "Bàn TB001", state: "Tốt", status: "ACTIVE", empty: true, version: 0 }];
      return route.fulfill({ status: 201, json: rows[0] });
    }
    if (request.method() === "PATCH") {
      expect(url.pathname).toBe("/api/v1/admin/tables/101");
      expect(request.postDataJSON()).toEqual({ state: "Lỗi", expectedVersion: 0 });
      rows[0] = { ...rows[0], state: "Lỗi", status: "OUT_OF_SERVICE", version: 1 };
      return route.fulfill({ json: rows[0] });
    }
    if (request.method() === "DELETE") {
      expect(url.searchParams.get("expectedVersion")).toBe("1");
      if (conflict) return route.fulfill({ status: 409, json: { detail: "Bàn còn phiên mở hoặc đang thanh toán." } });
      rows = []; return route.fulfill({ status: 204 });
    }
    const keyword = url.searchParams.get("keyword");
    const found = keyword && keyword !== "tb001" ? [] : rows;
    return route.fulfill({ json: { items: found, total: found.length, page: 0, size: 100 } });
  });
  await page.goto("http://127.0.0.1:15174/#admin-tables");
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  await page.getByLabel("Mã bàn *", { exact: true }).fill("TB001");
  await page.getByLabel("Tình trạng *", { exact: true }).selectOption("Tốt");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await page.getByRole("button", { name: "Sửa bàn TB001", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).selectOption("Lỗi");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("cell", { name: "Lỗi", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("tables-populated.png"), fullPage: true });
  await page.getByRole("searchbox").fill("tb001");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  conflict = true;
  await page.getByRole("button", { name: "Xóa bàn TB001", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Bàn còn phiên mở");
  await page.getByRole("button", { name: "Hủy xóa", exact: true }).click();
  conflict = false;
  await page.getByRole("button", { name: "Xóa bàn TB001", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Không tìm thấy bàn phù hợp.", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("tables-integrated.png"), fullPage: true });
});
