import { expect, test } from "@playwright/test";

const root = "http://127.0.0.1:15174/";
const initial = { id: "101", code: "TB001", name: "Bàn TB001", state: "Tốt", status: "ACTIVE", empty: true, version: 0 };
const replacement = { ...initial, id: "102", code: "TB002", name: "Bàn TB002" };
const list = rows => ({ items: rows, total: rows.length, page: 0, size: 10 });

async function setup(page) {
  const state = { role: "ADMIN", rows: [initial], calls: [], me: 0 };
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "old-table-session"));
  const identity = request => ({ id: request.headers().authorization === "Bearer new-table-session" ? "2" : "1", username: "fixture", fullName: "Fixture", role: state.role });
  await page.route("**/api/v1/auth/me", route => { state.me++; return route.fulfill({ json: identity(route.request()) }); });
  await page.route("**/api/v1/home/account", route => { const user = identity(route.request()); return route.fulfill({ json: { ...user, name: user.fullName } }); });
  await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: identity(route.request()).id, items: [] } }));
  await page.route("**/api/v1/home/highlights", route => route.fulfill({ json: { newest: [], mostOrdered: [] } }));
  await page.route("**/api/v1/admin/tables**", route => {
    state.calls.push(route.request().method());
    return route.fulfill({ json: list(state.rows) });
  });
  return state;
}

async function action(page, method) {
  if (method === "GET") {
    await page.getByRole("searchbox").fill("tb001");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  } else if (method === "POST") {
    await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
    await page.getByLabel("Mã bàn *", { exact: true }).fill("TB003");
    await page.getByLabel("Tình trạng *", { exact: true }).fill("Tốt");
    await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Chọn bàn TB001", exact: true }).click();
    if (method === "PATCH") {
      await page.getByLabel("Tình trạng *", { exact: true }).fill("Lỗi");
      await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Xóa bàn", exact: true }).click();
      await page.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
    }
  }
}

for (const status of [401, 403]) for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
  test(`${method} ${status} hides existing data and synchronizes the current session`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(`${root}#admin-tables`);
    await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
    await page.route("**/api/v1/admin/tables**", route => {
      state.role = "STAFF";
      return route.fulfill({ status, json: { detail: "Access revoked" } });
    });
    await action(page, method);
    await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Thêm bàn", exact: true })).toHaveCount(0);
    if (status === 401) await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBeNull();
    else {
      await expect.poll(() => state.me).toBeGreaterThan(1);
      await expect(page.getByRole("alert")).toContainText("Chỉ quản trị viên");
    }
  });

  test(`late ${method} ${status} cannot expire or block a rotated session`, async ({ page }) => {
    await setup(page);
    await page.goto(`${root}#admin-tables`);
    await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
    let release, started;
    let finished = false;
    const wait = new Promise(resolve => { release = resolve; });
    const seen = new Promise(resolve => { started = resolve; });
    await page.route("**/api/v1/admin/tables**", async route => {
      if (route.request().headers().authorization === "Bearer new-table-session") return route.fulfill({ json: list([replacement]) });
      started(); await wait;
      await route.fulfill({ status, json: {} }).catch(() => {});
      finished = true;
    });
    await action(page, method); await seen;
    await page.evaluate(() => { sessionStorage.setItem("smart_cafe_token", "new-table-session"); window.dispatchEvent(new Event("smart-cafe-auth-change")); });
    await expect(page.getByRole("button", { name: "Chọn bàn TB002", exact: true })).toBeVisible();
    release(); await expect.poll(() => finished).toBe(true);
    expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBe("new-table-session");
    await expect(page.getByRole("button", { name: "Chọn bàn TB002", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Thêm bàn", exact: true })).toBeEnabled();
  });
}

test("403 with unchanged ADMIN identity stays blocked without a verification loop", async ({ page }) => {
  const state = await setup(page);
  await page.goto(`${root}#admin-tables`);
  await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
  let denied = 0;
  await page.route("**/api/v1/admin/tables**", route => { denied++; return route.fulfill({ status: 403, json: {} }); });
  await action(page, "GET");
  await expect(page.getByRole("button", { name: "Xác minh lại quyền", exact: true })).toBeVisible();
  expect(denied).toBe(1);
  expect(state.me).toBe(2);
});

for (const role of ["ADMIN", "STAFF"]) test(`403 cancels pending navigation consistently for ${role}`, async ({ page }) => {
  const state = await setup(page);
  await page.goto(`${root}#admin-tables`);
  await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
  let release, started;
  const wait = new Promise(resolve => { release = resolve; });
  const seen = new Promise(resolve => { started = resolve; });
  await page.route("**/api/v1/admin/tables**", async route => { started(); await wait; return route.fulfill({ status: 403, json: {} }); });
  await action(page, "POST"); await seen;
  await page.evaluate(() => { location.hash = "#top"; });
  await expect(page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" })).toBeVisible();
  state.role = role; release();
  await expect(page.getByRole("alert")).toContainText(role === "ADMIN" ? "Quyền quản lý bàn đã bị từ chối" : "Chỉ quản trị viên");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/#admin-tables$/);
  await page.getByRole("link", { name: "Về trang chủ", exact: true }).click();
  await expect(page).toHaveURL(/#top$/);
  await expect(page.getByRole("heading", { name: "Quản lý bàn", exact: true })).toHaveCount(0);
});

test("dirty table drafts survive Back, hash navigation and a dismissed reload", async ({ page }) => {
  await setup(page);
  await page.goto(`${root}#admin`);
  await page.getByRole("link", { name: "Mở quản lý bàn", exact: true }).click();
  await page.getByRole("button", { name: "Chọn bàn TB001", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Lỗi");
  await page.goBack();
  const guard = page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" });
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(page).toHaveURL(/#admin-tables$/);
  await page.evaluate(() => { location.hash = "#top"; });
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(page).toHaveURL(/#admin-tables$/);
  const prompted = page.waitForEvent("dialog");
  const reload = page.evaluate(() => { window.location.reload(); });
  const warning = await prompted;
  expect(warning.type()).toBe("beforeunload"); await warning.dismiss(); await reload;
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Lỗi");
  await page.getByRole("link", { name: "Về trang chủ", exact: true }).click();
  await guard.getByRole("button", { name: "Rời trang", exact: true }).click();
  await expect(page).toHaveURL(/#top$/);
  await page.evaluate(() => { location.hash = "#admin-tables"; });
  await page.getByRole("button", { name: "Chọn bàn TB001", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Tốt");
});

test("Show List Table refreshes records even when already showing all tables", async ({ page }) => {
  const state = await setup(page);
  await page.goto(`${root}#admin-tables`);
  await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
  state.rows = [replacement];
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn TB002", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toHaveCount(0);
});

test("an accepted reload discards only the local draft and blocks writes until the new GET finishes", async ({ page }) => {
  await setup(page);
  let reads = 0, release, started;
  const wait = new Promise(resolve => { release = resolve; });
  const seen = new Promise(resolve => { started = resolve; });
  await page.route("**/api/v1/admin/tables**", async route => {
    expect(route.request().method()).toBe("GET");
    if (++reads > 1) { started(); await wait; }
    return route.fulfill({ json: list([initial]) });
  });
  await page.goto(`${root}#admin-tables`);
  await page.getByRole("button", { name: "Chọn bàn TB001", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Lỗi");
  const prompted = page.waitForEvent("dialog");
  const reload = page.reload();
  const warning = await prompted;
  expect(warning.type()).toBe("beforeunload"); await warning.accept();
  await seen;
  await expect(page.getByRole("button", { name: "Thêm bàn", exact: true })).toBeDisabled();
  release(); await reload;
  await page.getByRole("button", { name: "Chọn bàn TB001", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Tốt");
  expect(reads).toBe(2);
});

for (const method of ["POST", "PATCH", "DELETE"]) {
  test(`navigation waits for a slow ${method} and re-entry reads authoritative data`, async ({ page }) => {
    const state = await setup(page);
    await page.goto(`${root}#admin-tables`);
    await expect(page.getByRole("button", { name: "Chọn bàn TB001", exact: true })).toBeVisible();
    let release, started;
    const wait = new Promise(resolve => { release = resolve; });
    const seen = new Promise(resolve => { started = resolve; });
    let writes = 0;
    await page.route("**/api/v1/admin/tables**", async route => {
      if (route.request().method() === "GET") return route.fulfill({ json: list(state.rows) });
      writes++; started(); await wait;
      const saved = method === "POST" ? { ...initial, id: "103", code: "TB003", name: "Bàn TB003" }
        : { ...initial, state: "Lỗi", status: "OUT_OF_SERVICE", version: 1 };
      state.rows = method === "DELETE" ? [] : [saved];
      return route.fulfill(method === "DELETE" ? { status: 204 } : { status: method === "POST" ? 201 : 200, json: saved });
    });
    await action(page, method); await seen;
    // A modal DELETE traps clicks; hash navigation must still use the shell guard.
    if (method === "DELETE") await page.evaluate(() => { location.hash = "#top"; });
    else await page.getByRole("link", { name: "Về trang chủ", exact: true }).click();
    const guard = page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" });
    await expect(guard).toBeVisible();
    await expect(guard.getByRole("button", { name: "Rời trang", exact: true })).toBeDisabled();
    release();
    await expect(guard.getByRole("button", { name: "Rời trang", exact: true })).toBeEnabled();
    await guard.getByRole("button", { name: "Rời trang", exact: true }).click();
    await expect(page).toHaveURL(/#top$/);
    await page.evaluate(() => { location.hash = "#admin-tables"; });
    if (method === "DELETE") await expect(page.getByRole("heading", { name: "Chưa có bàn", exact: true })).toBeVisible();
    else await expect(page.getByRole("button", { name: `Chọn bàn ${state.rows[0].code}`, exact: true })).toBeEnabled();
    expect(writes).toBe(1);
  });
}
