import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { productMocks, loginFromPage, profileFromHeader, staffProfile, passwordStatus } from "./account-fixtures.js";
import { expectFieldContrast } from "./field-contrast.js";

async function screenshot(page, name) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: "instant" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: test.info().outputPath(name), fullPage: true });
}
async function open(page, overrides) {
  const api = await productMocks(page, overrides);
  await loginFromPage(page);
  await profileFromHeader(page);
  return api;
}
async function navigateStaffPortal(page, label) {
  const drawer = page.getByRole("button", { name: "Mở menu quản trị", exact: true });
  if (await drawer.isVisible()) await drawer.click();
  await page.getByRole("navigation", { name: "Chức năng nhân viên" }).getByRole("link", { name: label, exact: true }).click();
}

async function fillPasswords(page, current = "OldPassword1", next = "NewPassword2", confirm = next) {
  await page.getByLabel("Mật khẩu hiện tại", { exact: true }).fill(current);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(next);
  await page.getByLabel("Xác nhận mật khẩu mới", { exact: true }).fill(confirm);
}

for (const mismatch of [{ id: "9007199254740993" }, { role: "ADMIN" }]) {
  test(`profile with wrong ${Object.keys(mismatch)[0]} cannot reach the account page`, async ({ page }) => {
    await productMocks(page);
    await page.route("**/api/v1/profiles/me", route => route.fulfill({ json: {
      ...staffProfile, ...mismatch, name: "Other profile fixture", email: "other@example.test", salary: "77449911",
    } }));
    await loginFromPage(page);
    await page.goto("/#account");
    await expect(page.getByRole("heading", { name: "Chưa tải được hồ sơ" })).toBeVisible();
    await expect(page.getByText(/Other profile fixture|other@example\.test|77\.449\.911/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toHaveCount(0);
  });
}

test("an unmatched PATCH response requires a verified reload before editing again", async ({ page }) => {
  await productMocks(page);
  let writes = 0, failedRead = false;
  await page.route("**/api/v1/profiles/me", route => {
    if (route.request().method() !== "PATCH") {
      if (writes && !failedRead) {
        failedRead = true;
        return route.fulfill({ status: 503, json: {} });
      }
      return route.fallback();
    }
    writes++;
    return route.fulfill({ json: { ...staffProfile, id: "204", name: "Other profile fixture" } });
  });
  await loginFromPage(page);
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Tên mới");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Chưa xác nhận được kết quả cập nhật.", { exact: false })).toBeVisible();
  await expect(page.getByText("Other profile fixture")).toHaveCount(0);
  await expect(page.getByText("Thông tin cá nhân đã được cập nhật thành công.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Tên mới");
  await page.getByRole("button", { name: "Tải lại hồ sơ" }).click();
  await expect(page.getByRole("alert")).toContainText("Dịch vụ hồ sơ tạm thời chưa khả dụng.");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Tên mới");
  await expect(page.getByRole("alert")).toContainText("Kết quả lần lưu trước chưa được xác nhận.");
  await page.getByRole("button", { name: "Bỏ bản nháp và dùng hồ sơ mới" }).click();
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeEnabled();
  expect(writes).toBe(1);
});


for (const scenario of [
  { label: "an exact next version and saved field", nextVersion: "9007199254740994", savedName: "Tên mới", ok: true },
  { label: "a stale version", nextVersion: "9007199254740993", savedName: "Tên mới" },
  { label: "a version jump", nextVersion: "9007199254740995", savedName: "Tên mới" },
  { label: "a different saved field", nextVersion: "9007199254740994", savedName: "Tên khác" },
]) test(`profile verifies a PATCH response with ${scenario.label}`, async ({ page }) => {
  const version = "9007199254740993";
  await productMocks(page, { version });
  const writes = [];
  await page.route("**/api/v1/profiles/me", route => {
    if (route.request().method() !== "PATCH") return route.fallback();
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { ...staffProfile, name: scenario.savedName,
      phone: "090 222 3333", version: scenario.nextVersion } });
  });
  await loginFromPage(page);
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Tên mới");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  const success = page.getByText("Thông tin cá nhân đã được cập nhật thành công.");
  if (scenario.ok) {
    await expect(success).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Tài khoản hiện tại" }).getByText("090 222 3333", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeEnabled();
  } else {
    await expect(page.getByText("Chưa xác nhận được kết quả cập nhật.", { exact: false })).toBeVisible();
    await expect(success).toHaveCount(0);
    await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Tên mới");
    await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
  }
  expect(writes).toEqual([{ version, name: "Tên mới" }]);
});

for (const first of ["auth/me", "home/account"]) test(`profile waits for ${first} and the other projection before matching the exact large ID`, async ({ page }) => {
  const id = "9007199254740993";
  const auth = Promise.withResolvers(), home = Promise.withResolvers();
  await productMocks(page);
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "initial-ui-test-only"));
  await page.route("**/api/v1/auth/me", async route => {
    await auth.promise;
    await route.fulfill({ contentType: "application/json",
      body: '{"id":' + id + ',"username":' + JSON.stringify(staffProfile.username) + ',"role":"STAFF"}' });
  });
  await page.route("**/api/v1/home/account", async route => {
    await home.promise;
    await route.fulfill({ json: { ...staffProfile, id } });
  });
  let reads = 0;
  await page.route("**/api/v1/profiles/me", route => {
    reads++;
    return route.fulfill({ json: { ...staffProfile, id } });
  });
  await page.goto("/#account");
  const firstResponse = page.waitForResponse(response => response.url().endsWith(`/api/v1/${first}`) && response.ok());
  if (first === "auth/me") auth.resolve();
  else home.resolve();
  await firstResponse;
  await expect(page.getByText("Đang xác minh tài khoản…")).toBeVisible();
  expect(reads).toBe(0);
  auth.resolve();
  home.resolve();
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeVisible();
  expect(reads).toBeGreaterThan(0);
});

test("raw large Auth ID survives login, reload and password rotation", async ({ page }) => {
  const id = "9223372036854775807";
  const api = await productMocks(page, { id });
  const rawUser = '{"id":' + id + ',"username":' + JSON.stringify(staffProfile.username) + ',"role":"STAFF"}';
  await page.route("**/api/v1/auth/login", route => route.fulfill({
    contentType: "application/json",
    body: '{"token":"initial-ui-test-only","user":' + rawUser + ',' + JSON.stringify(passwordStatus).slice(1),
  }));
  await page.route("**/api/v1/auth/me", route => route.fulfill({
    contentType: "application/json", body: rawUser,
  }));
  await loginFromPage(page);
  await profileFromHeader(page);
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeVisible();
  await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click();
  await fillPasswords(page);
  await page.getByRole("button", { name: "Cập nhật mật khẩu", exact: true }).click();
  await expect(page.getByText("Đổi mật khẩu thành công.", { exact: false })).toBeVisible();
  await expect.poll(() => api.calls.some(call => call.method === "GET"
    && call.authorization === "Bearer replacement-ui-test-only")).toBe(true);
  expect(api.calls.filter(call => call.method === "POST")).toHaveLength(1);
});

for (const role of ["ADMIN", "STAFF"]) test(`${role} profile uses one layout and only allows inline name/address/phone`, async ({ page }, info) => {
  const api = await open(page, { role });
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.locator(".personnel-fields")).toContainText("8.500.000");
  await expect(page.locator(".personnel-fields")).toContainText("15/03/1998");
  await expect(page.locator(".personnel-fields")).not.toContainText("synthetic@example.test");
  await expect(page.locator(".personnel-page input")).toHaveCount(0);
  if (info.project.name === "desktop") { await page.setViewportSize({ width: 1440, height: 900 }); await screenshot(page, `profile-${role.toLowerCase()}.png`); }
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toBeFocused();
  await expect(page.locator(".personnel-page input")).toHaveCount(3);
  await page.getByLabel("Họ và tên", { exact: true }).fill("Nguyễn Ánh O'An");
  await page.getByLabel("Địa chỉ", { exact: true }).fill("  Đường O'Connell, Đà Nẵng  ");
  await page.getByLabel("Điện thoại", { exact: true }).fill("+84 900 123 456");
  if (info.project.name === "desktop" && role === "STAFF") await screenshot(page, "profile-edit.png");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("status")).toContainText("cập nhật thành công");
  await expect(page.getByRole("button", { name: "Tài khoản Nguyễn Ánh O'An" })).toBeVisible();
  expect(api.calls.filter(call => call.method === "PATCH")[0].body).toEqual({ version: "7", name: "Nguyễn Ánh O'An", address: "  Đường O'Connell, Đà Nẵng  ", phone: "+84 900 123 456" });
  if (info.project.name === "desktop" && role === "STAFF") await screenshot(page, "profile-success.png");
  await page.reload();
  await expect(page.locator(".personnel-fields")).toContainText("Nguyễn Ánh O'An");
});

test("Cancel restores snapshot and never writes; leaving a dirty form requires a choice", async ({ page }) => {
  const api = await open(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Bản nháp");
  await page.getByRole("link", { name: "Bỏ qua điều hướng", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page).toHaveURL(/#account\/edit$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#staff"; });
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Bản nháp");
  await page.getByLabel("Họ và tên", { exact: true }).fill("   ");
  await page.evaluate(() => { location.hash = "#staff"; });
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await page.getByRole("button", { name: "Hủy thay đổi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeFocused();
  expect(api.calls.filter(call => call.method === "PATCH")).toHaveLength(0);
  await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page).toHaveURL(/#account$/);
  await page.goBack();
  await expect(page).toHaveURL(/#account-password$/);
  await page.goForward();
  await expect(page).toHaveURL(/#account$/);
});

test("logout from the header confirms before discarding a dirty profile", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Bản nháp");
  const trigger = page.getByRole("button", { name: /^Tài khoản / });
  const signOut = page.getByRole("button", { name: "Đăng xuất", exact: true });
  const confirmation = page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" });
  await trigger.click();
  await signOut.click();
  await confirmation.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Bản nháp");
  await trigger.click();
  await signOut.click();
  await confirmation.getByRole("button", { name: "Rời trang" }).click();
  await expect(page).toHaveURL(/#login$/);
});

test("cancelling account button navigation leaves browser history untouched", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  const name = page.getByLabel("Họ và tên", { exact: true });
  await name.fill("Bản nháp");
  const historyLength = await page.evaluate(() => history.length);
  await navigateStaffPortal(page, "Bán hàng");
  await expect(page).toHaveURL(/#account\/edit$/);
  await page.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
  await expect(name).toHaveValue("Bản nháp");
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await page.getByRole("button", { name: "Hủy thay đổi" }).click();
  await page.goBack();
  await expect(page).toHaveURL(/#staff$/);
});

for (const fallback of [false, true]) test(`cancelling browser Back preserves both previous entry and draft (${fallback ? "history.state" : "native"})`, async ({ page }) => {
  if (fallback) await page.addInitScript(() => {
    Object.defineProperty(window, "navigation", { value: undefined });
    history.replaceState({ agencyState: "preserved" }, "");
  });
  const api = await productMocks(page);
  await page.addInitScript(token => sessionStorage.setItem("smart_cafe_token", token), api.token());
  await page.goto("/#staff");
  if (fallback) {
    expect(await page.evaluate(() => window.navigation)).toBeUndefined();
    expect(await page.evaluate(() => history.state?.agencyState)).toBe("preserved");
  }
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  const name = page.getByLabel("Họ và tên", { exact: true });
  await name.fill("Bản nháp");
  await page.goBack();
  const confirmation = page.getByRole("dialog", { name: "Rời trang đang chỉnh sửa?" });
  await confirmation.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
  await expect(page).toHaveURL(/#account\/edit$/);
  await expect(name).toHaveValue("Bản nháp");
  await page.goBack();
  await confirmation.getByRole("button", { name: "Rời trang" }).click();
  await expect(page).toHaveURL(/#staff$/);
  if (fallback) expect(await page.evaluate(() => history.state?.agencyState)).toBe("preserved");
  await page.goForward();
  await expect(page).toHaveURL(/#account\/edit$/);
  await expect(name).toHaveValue(staffProfile.name);
  if (fallback) expect(await page.evaluate(() => history.state?.__leckerHashEntry)).toBeGreaterThan(0);
});

test("a late profile response cannot override a denied staff recheck", async ({ page }) => {
  await productMocks(page);
  let socket, sessions = 0, recheck = false;
  const profileGate = Promise.withResolvers();
  const profileStarted = Promise.withResolvers();
  const profileFinished = Promise.withResolvers();
  const accountGate = Promise.withResolvers();
  const accountStarted = Promise.withResolvers();
  await page.routeWebSocket("**/api/v1/news/events", connection => {
    sessions++;
    connection.onMessage(() => {
      socket = connection;
      connection.send(JSON.stringify({ type: "READY" }));
    });
  });
  await page.route("**/api/v1/home/account", async route => {
    if (!recheck) return route.fallback();
    accountStarted.resolve();
    await accountGate.promise;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route("**/api/v1/profiles/me", async route => {
    profileStarted.resolve();
    await profileGate.promise;
    await route.fulfill({ json: { ...staffProfile, name: "Hồ sơ tải chậm" } });
    profileFinished.resolve();
  });
  await loginFromPage(page);
  await expect.poll(() => Boolean(socket)).toBe(true);
  await page.getByRole("button", { name: /^Tài khoản / }).click();
  await page.getByRole("button", { name: "Thông tin tài khoản", exact: true }).click();
  await profileStarted.promise;
  recheck = true;
  await socket.close({ code: 1008 });
  await accountStarted.promise;
  await expect(page.getByRole("button", { name: /^Thông báo/ })).toHaveCount(0);
  profileGate.resolve();
  await profileFinished.promise;
  await expect(page.getByRole("status")).toContainText("Đang xác minh tài khoản");
  await expect(page.locator(".personnel-fields")).toHaveCount(0);
  accountGate.resolve();
  await expect(page.getByRole("link", { name: "Đăng nhập", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tài khoản / })).toHaveCount(0);
  await expect(page.locator(".personnel-fields")).toHaveCount(0);
  expect(sessions).toBe(1);
});

test("an older identity response cannot replace a confirmed profile edit", async ({ page }) => {
  await productMocks(page);
  let denyingFeed = false;
  const stopFeed = Promise.withResolvers();
  const checking = Promise.withResolvers();
  const confirmIdentity = Promise.withResolvers();
  const patchStarted = Promise.withResolvers();
  const releasePatch = Promise.withResolvers();
  await page.route("**/api/v1/home/notifications", async route => {
    await stopFeed.promise;
    denyingFeed = true;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route("**/api/v1/home/account", async route => {
    if (!denyingFeed) return route.fallback();
    checking.resolve();
    await confirmIdentity.promise;
    return route.fulfill({ json: staffProfile });
  });
  await page.route("**/api/v1/profiles/me", async route => {
    if (route.request().method() !== "PATCH") return route.fallback();
    patchStarted.resolve();
    await releasePatch.promise;
    return route.fulfill({ json: { ...staffProfile, name: "Nguyễn Ánh", version: "8" } });
  });
  await loginFromPage(page);
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Nguyễn Ánh");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await patchStarted.promise;
  stopFeed.resolve();
  await checking.promise;
  try {
    await expect(page.locator(".personnel-fields")).toHaveCount(0);
    const patch = page.waitForResponse(response => response.url().endsWith("/api/v1/profiles/me")
      && response.request().method() === "PATCH");
    releasePatch.resolve();
    await patch;
    await expect(page.locator(".personnel-fields")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("smart_cafe_user")).fullName))
      .toBe(staffProfile.name);
  } finally {
    releasePatch.resolve();
    confirmIdentity.resolve();
  }
  await expect(page.getByRole("button", { name: "Tài khoản Nguyễn Ánh", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#account$/);
  await expect(page.locator(".personnel-fields")).toContainText("Nguyễn Ánh");
});

for (const outcome of ["same version", "temporary error", "new version", "revoked"]) test(`suspended profile guards navigation and handles ${outcome}`, async ({ page }) => {
  if (outcome === "same version") await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
  const denied = Promise.withResolvers(), release = Promise.withResolvers(), entered = Promise.withResolvers();
  let checking = false, failed = false;
  const version = "9007199254740993";
  const api = await productMocks(page, { version });
  await page.route("**/api/v1/home/notifications", async route => {
    await denied.promise;
    checking = true;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route("**/api/v1/home/account", async route => {
    if (!checking) return route.fallback();
    entered.resolve();
    await release.promise;
    if (outcome === "temporary error" && !failed) {
      failed = true;
      return route.fulfill({ status: 503, json: {} });
    }
    return outcome === "revoked" ? route.fulfill({ status: 403, json: {} }) : route.fallback();
  });
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "initial-ui-test-only"));
  await page.goto("/#top");
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  const name = page.getByLabel("Họ và tên", { exact: true });
  await name.fill("Tên đã nhập");
  await page.getByLabel("Địa chỉ", { exact: true }).fill("Địa chỉ bản nháp");
  await page.getByLabel("Điện thoại", { exact: true }).fill("0900000001");
  if (outcome === "new version") await page.route("**/api/v1/profiles/me", route => route.fulfill({
    json: { ...staffProfile, name: "Tên từ máy chủ", version: "9007199254740994" },
  }));
  denied.resolve();
  await entered.promise;
  await expect(name).toHaveCount(0);
  if (outcome === "same version") await page.goBack();
  else await navigateStaffPortal(page, "Bảng phục vụ");
  await page.getByRole("button", { name: "Tiếp tục chỉnh sửa" }).click();
  await expect(page).toHaveURL(/#account\/edit$/);
  release.resolve();
  if (outcome === "temporary error") {
    await expect(page.getByText("Chưa tải được thông tin tài khoản.")).toBeVisible();
    await expect(name).toHaveCount(0);
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  }
  if (outcome === "revoked") {
    await expect(page.getByText("Vui lòng đăng nhập bằng tài khoản nhân viên hoặc quản trị viên.")).toBeVisible();
    await expect(name).toHaveCount(0);
  } else {
    await expect(name).toHaveValue("Tên đã nhập");
    await expect(page.getByLabel("Địa chỉ", { exact: true })).toHaveValue("Địa chỉ bản nháp");
    await expect(page.getByLabel("Điện thoại", { exact: true })).toHaveValue("0900000001");
    if (outcome === "new version") {
      await expect(page.getByRole("alert")).toContainText("Hồ sơ trên máy chủ đã thay đổi");
      await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
      await page.getByRole("button", { name: "Bỏ bản nháp và dùng hồ sơ mới" }).click();
      await expect(page.locator(".personnel-fields")).toContainText("Tên từ máy chủ");
    } else await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
  }
  expect(api.calls.filter(call => call.method === "PATCH")).toHaveLength(0);
});

for (const outcome of ["rotates", "uncertain", "expires first", "switches account"]) test(`password request during identity suspension ${outcome}`, async ({ page }) => {
  const api = await productMocks(page);
  const denial = Promise.withResolvers(), verification = Promise.withResolvers(), headerStarted = Promise.withResolvers();
  const password = Promise.withResolvers(), posted = Promise.withResolvers();
  let recheck = false, posts = 0;
  await page.route("**/api/v1/home/notifications", async route => {
    await denial.promise;
    if (route.request().headers().authorization !== "Bearer initial-ui-test-only") return route.fallback();
    recheck = true;
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route("**/api/v1/home/account", async route => {
    if (!recheck || route.request().headers().authorization !== "Bearer initial-ui-test-only") return route.fallback();
    headerStarted.resolve();
    await verification.promise;
    return route.fulfill(["rotates", "expires first"].includes(outcome) ? { status: 401, json: {} } : { json: staffProfile }).catch(() => {});
  });
  await page.route("**/api/v1/profiles/me/password", async route => {
    posts++;
    posted.resolve();
    await password.promise;
    if (outcome === "rotates") return route.fallback();
    if (outcome === "uncertain") return route.abort("connectionreset");
    return route.fulfill({ json: { token: "late-password-replacement", ...passwordStatus } }).catch(() => {});
  });
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "initial-ui-test-only"));
  await page.goto("/#account-password");
  await fillPasswords(page);
  await page.getByRole("button", { name: "Cập nhật mật khẩu", exact: true }).click();
  await posted.promise;
  denial.resolve();
  await headerStarted.promise;
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveCount(0);
  if (outcome === "expires first") {
    verification.resolve();
    await expect(page.getByText("Nếu vừa gửi yêu cầu đổi mật khẩu", { exact: false })).toBeVisible();
  }
  if (outcome === "switches account") {
    const other = { ...staffProfile, id: "204", name: "Tài khoản thứ hai" };
    await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: other.id, items: [] } }));
    await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { id: other.id, username: "fixture-two", role: other.role } }));
    await page.route("**/api/v1/home/account", route => route.fulfill({ json: other }));
    await page.route("**/api/v1/profiles/me", route => route.fulfill({ json: other }));
    await page.evaluate(() => {
      sessionStorage.setItem("smart_cafe_token", "second-ui-session");
      window.dispatchEvent(new Event("smart-cafe-auth-change"));
    });
    await expect(page.getByRole("button", { name: "Tài khoản Tài khoản thứ hai" })).toBeVisible();
  }
  password.resolve();
  if (outcome === "rotates") {
    await expect(page).toHaveURL(/#account$/);
    verification.resolve();
    await expect(page.getByText("Đổi mật khẩu thành công.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token") === "replacement-ui-test-only")).toBe(true);
    await expect.poll(() => api.calls.some(call => call.method === "GET" && call.authorization === "Bearer replacement-ui-test-only")).toBe(true);
  } else if (outcome === "uncertain") {
    verification.resolve();
    await expect(page.getByText("Chưa xác nhận được kết quả đổi mật khẩu.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Xác thực lại" })).toBeVisible();
    await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveValue("");
  } else {
    verification.resolve();
    await expect(page).toHaveURL(/#account-password$/);
    await expect(page.getByText("Đổi mật khẩu thành công.", { exact: false })).toHaveCount(0);
    const expectedToken = outcome === "switches account" ? "second-ui-session" : "initial-ui-test-only";
    expect(await page.evaluate(token => sessionStorage.getItem("smart_cafe_token") === token, expectedToken)).toBe(true);
  }
  expect(posts).toBe(1);
});

test("a newer verified Header read replaces an older profile display", async ({ page }) => {
  await page.clock.install();
  let headerName = staffProfile.name, feedReads = 0;
  await productMocks(page);
  await page.route("**/api/v1/home/account", route => route.fulfill(route.request().headers().authorization
    ? { json: { ...staffProfile, name: headerName } } : { status: 401, json: {} }));
  await page.route("**/api/v1/home/notifications", route => ++feedReads === 1
    ? route.fulfill({ json: { recipientId: staffProfile.id, items: [] } }) : route.fulfill({ status: 403, json: {} }));
  await loginFromPage(page);
  await profileFromHeader(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Tên đã lưu trên tab này");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("button", { name: "Tài khoản Tên đã lưu trên tab này" })).toBeVisible();
  await page.evaluate(() => { location.hash = "#top"; });
  await expect(page.getByRole("button", { name: "Tài khoản Tên đã lưu trên tab này" })).toBeVisible();
  headerName = "Tên mới từ thiết bị khác";
  await page.clock.fastForward(5100);
  await expect(page.getByRole("button", { name: "Tài khoản Tên mới từ thiết bị khác" })).toBeVisible();
  expect(feedReads).toBe(2);
});

test("validation has field links, focus and no mutation", async ({ page }, info) => {
  const api = await open(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("   ");
  await page.getByLabel("Điện thoại", { exact: true }).fill("x".repeat(21));
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("link", { name: "Họ và tên không được để trống." }).click();
  await expect(page.getByLabel("Họ và tên", { exact: true })).toBeFocused();
  expect(api.calls.filter(call => call.method === "PATCH")).toHaveLength(0);
  if (info.project.name === "desktop") await screenshot(page, "profile-validation.png");
});

test("server capability and decimal precision remain authoritative in the product view", async ({ page }) => {
  await open(page, { canUpdateProfile: false, salary: "999999999999999999", version: "9007199254740993" });
  await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toHaveCount(0);
  await expect(page.locator(".personnel-fields")).toContainText("999.999.999.999.999.999");
});

test("Header and Profile use the replacement in memory when browser storage rejects writes", async ({ page }) => {
  const api = await productMocks(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("smart_cafe_")) throw new DOMException("Test storage quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await loginFromPage(page);
  await profileFromHeader(page);
  await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click();
  await fillPasswords(page);
  await page.getByRole("button", { name: "Cập nhật mật khẩu", exact: true }).click();
  await expect(page).toHaveURL(/#account$/);
  await expect(page.locator(".personnel-fields")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("button", { name: "Tài khoản Nguyễn Minh An", exact: true })).toBeVisible();
  expect(api.calls.filter(call => call.method === "GET").at(-1).authorization === `Bearer ${api.token()}`).toBe(true);
});

test("leaving the password page discards secrets after explicit confirmation", async ({ page }) => {
  const api = await open(page);
  await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click();
  await fillPasswords(page);
  await navigateStaffPortal(page, "Bảng phục vụ");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Rời trang", exact: true }).click();
  await expect(page).toHaveURL(/#staff$/);
  await page.goBack();
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveValue("");
  expect(api.calls.filter(call => call.method === "POST")).toHaveLength(0);
});

test("409 reloads the latest profile and requires a new edit snapshot", async ({ page }, info) => {
  await open(page);
  let patches = 0;
  const { staffProfile } = await import("./account-fixtures.js");
  await page.route("**/api/v1/profiles/me", route => {
    if (route.request().method() === "PATCH") { patches++; return route.fulfill({ status: 409, json: { code: "PROFILE_CONFLICT" } }); }
    return route.fulfill({ json: { ...staffProfile, version: "8", name: "Dữ liệu mới từ máy chủ" } });
  });
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Bản nháp cũ");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Hồ sơ trên máy chủ đã thay đổi");
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Bản nháp cũ");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
  await page.getByRole("button", { name: "Bỏ bản nháp và dùng hồ sơ mới" }).click();
  await expect(page.locator(".personnel-fields")).toContainText("Dữ liệu mới từ máy chủ");
  await expect(page.locator(".personnel-page input")).toHaveCount(0);
  expect(patches).toBe(1);
  if (info.project.name === "desktop") await screenshot(page, "profile-conflict.png");
});

test("password warning survives reload; change rotates bearer and returns to Profile", async ({ page }, info) => {
  const api = await open(page, { mustChangePassword: true });
  await expect(page.getByRole("complementary", { name: "Cảnh báo mật khẩu" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Cảnh báo mật khẩu" })).toBeVisible();
  if (info.project.name === "desktop") await screenshot(page, "profile-expiry.png");
  await page.getByRole("complementary", { name: "Cảnh báo mật khẩu" }).getByRole("link", { name: "Đổi mật khẩu" }).click();
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Hiện mật khẩu hiện tại", exact: true }).click();
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ẩn mật khẩu hiện tại", exact: true }).click();
  if (info.project.name === "desktop") await screenshot(page, "change-password.png");
  await fillPasswords(page, "OldPassword1", "NewPassword2", "DoesNotMatch1");
  await page.getByRole("button", { name: "Cập nhật mật khẩu", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("khớp chính xác");
  await page.getByLabel("Xác nhận mật khẩu mới", { exact: true }).fill("NewPassword2");
  await page.getByRole("button", { name: "Cập nhật mật khẩu", exact: true }).click();
  await expect(page).toHaveURL(/#account$/);
  await expect(page.getByRole("status").filter({ hasText: "Đổi mật khẩu thành công" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Cảnh báo mật khẩu" })).toHaveCount(0);
  await expect(page.getByLabel("Mật khẩu hiện tại", { exact: true })).toHaveCount(0);
  expect(api.calls.filter(call => call.method === "POST")).toHaveLength(1);
  const lastGet = api.calls.filter(call => call.method === "GET").at(-1);
  expect(lastGet.authorization === `Bearer ${api.token()}`).toBe(true);
  if (info.project.name === "desktop") await screenshot(page, "password-success.png");
});

test("loading, nullable fields, unavailable and retry are explicit", async ({ page }, info) => {
  await open(page, { address: null, phone: null, salary: null, birthday: null, gender: null });
  await expect(page.locator(".personnel-fields").getByText("Chưa cập nhật", { exact: true })).toHaveCount(5);
  if (info.project.name === "desktop") await screenshot(page, "profile-empty.png");
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route("**/api/v1/profiles/me", async route => { await pending; return route.fulfill({ status: 503, json: { code: "PROFILE_UNAVAILABLE" } }); });
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Đang tải hồ sơ");
  if (info.project.name === "desktop") await screenshot(page, "profile-loading.png");
  release();
  await expect(page.getByRole("alert")).toContainText("tạm thời");
  if (info.project.name === "desktop") await screenshot(page, "profile-error.png");
  const { staffProfile } = await import("./account-fixtures.js");
  await page.route("**/api/v1/profiles/me", route => route.fulfill({ json: staffProfile }));
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.locator(".personnel-fields")).toContainText("Nguyễn Minh An");
});

test("editable profile and change-password fields have sufficient boundary contrast", async ({ page, isMobile }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1366, height: 768 });
  await open(page);
  await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
  for (const state of ["profile-edit", "change-password"]) {
    if (state === "change-password") {
      await page.getByRole("button", { name: "Hủy thay đổi" }).click();
      await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click();
    }
    const fields = page.locator(".personnel-card input");
    await expect(fields).toHaveCount(3);
    for (const field of await fields.all()) {
      await expect(field).toBeEditable();
      await field.blur();
      await expectFieldContrast(field, ".personnel-grid");
      await field.focus();
      await expectFieldContrast(field, ".personnel-grid");
    }
    await fields.last().blur();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${state}-evidence.png`), fullPage: true, scale: "css" });
  }
});

test("responsive layouts and axe checks cover view/edit/password states", async ({ page }, info) => {
  test.setTimeout(90000);
  const errors = [];
  const consoleErrors = [];
  const guestDenials = new Map();
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.status() === 401 && new URL(response.url()).pathname === "/api/v1/home/account"
      && !response.request().headers().authorization) guestDenials.set(response.url(), (guestDenials.get(response.url()) || 0) + 1);
  });
  page.on("console", message => { if (message.type() === "error") consoleErrors.push({ text: message.text(), url: message.location().url }); });
  await open(page);
  const sizes = info.project.name === "desktop" ? [[1920,1080], [1440,900], [1366,768], [1025,768], [1024,768], [881,768], [768,1024], [390,844]] : [[390,844]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `profile at ${width}×${height}`).toBeLessThanOrEqual(width);
    await expect(page.getByRole("button", { name: "Cập nhật thông tin" })).toBeVisible();
    if (width === 1025) await expect(page.getByRole("button", { name: "Mở menu quản trị", exact: true })).toBeHidden();
    if (width === 1024) {
      const toggle = page.getByRole("button", { name: "Mở menu quản trị", exact: true });
      await toggle.press("Enter");
      await expect(page.getByRole("navigation", { name: "Chức năng nhân viên" })
        .getByRole("link", { name: "Hóa đơn", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Đóng thanh điều hướng" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(toggle).toBeFocused();
    }
    if (info.project.name === "desktop") await screenshot(page, `profile-${width}x${height}.png`);
  }
  for (const state of ["view", "edit", "password"]) {
    if (state === "edit") await page.getByRole("button", { name: "Cập nhật thông tin" }).click();
    if (state === "password") { await page.getByRole("button", { name: "Hủy thay đổi" }).click(); await page.locator(".personnel-form-actions").getByRole("link", { name: "Đổi mật khẩu", exact: true }).click(); }
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const actions = page.locator(".personnel-form-actions").getByRole(state === "view" ? "link" : "button");
    const firstAction = actions.first();
    const primary = page.locator(".personnel-form-actions .hero-cta");
    expect((await firstAction.boundingBox()).y).toBeLessThan((await primary.boundingBox()).y);
    await firstAction.focus();
    await page.keyboard.press("Tab");
    await expect(primary).toBeFocused();
    if (info.project.name === "mobile") await screenshot(page, `account-${state}-mobile.png`);
  }
  expect(errors).toEqual([]);
  expect(guestDenials.size).toBe(1);
  // Only the observed anonymous Header denial is expected; authenticated or additional failures still fail.
  const unexpected = consoleErrors.filter(error => {
    const count = guestDenials.get(error.url) || 0;
    if (!error.text.includes("status of 401") || count === 0) return true;
    guestDenials.set(error.url, count - 1);
    return false;
  });
  expect(unexpected).toEqual([]);
  if (info.project.name === "desktop") await screenshot(page, "password-mobile.png");
});
