import { expect, test } from "@playwright/test";

const qr = "9ac90df2-f81c-4362-ad3e-d2aee1cb3f7b";
const proof = "1893456000.123." + "P".repeat(43);
const bearer = "T".repeat(43);
const joinHash = "#join-table?" + new URLSearchParams({ qr, proof });
const sessionKey = "lecker_customer_session";

async function publicStubs(page) {
  await page.route("**/api/v1/home/account", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/api/v1/customer/menu/categories", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/customer/menu/items?*", route => route.fulfill({
    json: { content: [], totalElements: 0, page: 0, size: 20 },
  }));
  await page.route("**/api/v1/customer/csrf", route => route.fulfill({ json: { headerName: "X-CSRF-TOKEN", token: "fixture" } }));
}

test("an anonymous guest confirms the invitation, stores the response only and opens the matching table menu", async ({ page }) => {
  const requests = [];
  let posted = 0;
  await publicStubs(page);
  page.on("request", request => requests.push(request.url()));
  await page.route("**/api/v1/customer/tables/qr/" + qr + "/join", route => {
    posted++;
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().headers()["x-csrf-token"]).toBe("fixture");
    expect(route.request().postDataJSON()).toEqual({ joinProof: proof });
    return route.fulfill({ json: { sessionId: "123", token: bearer, tableNumber: "42", tableName: "Bàn 42",
      expiresAt: "2030-01-01T00:00:00Z" } });
  });

  await page.goto("/" + joinHash);
  await expect(page.getByRole("heading", { name: "Tham gia bàn gọi món" })).toBeVisible();
  await expect(page).toHaveURL(/#join-table$/);
  expect(posted).toBe(0);
  await page.getByRole("button", { name: "Tham gia và mở thực đơn" }).click();
  await expect(page).toHaveURL(/#customer$/);
  await expect(page.getByText("BÀN 42", { exact: true })).toBeVisible();
  expect(posted).toBe(1);
  expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), sessionKey)).toMatchObject({
    sessionId: "123", token: bearer, tableNumber: "42",
  });
  expect(requests.every(url => !url.includes(proof) && !url.includes(bearer))).toBe(true);
});

for (const status of [403, 409]) {
  test("an unavailable guest invitation " + status + " offers read-only browsing and saves no session", async ({ page }) => {
    await publicStubs(page);
    await page.route("**/api/v1/customer/tables/qr/" + qr + "/join", route => route.fulfill({ status, json: {} }));
    await page.goto("/" + joinHash);
    await page.getByRole("button", { name: "Tham gia và mở thực đơn" }).click();
    await expect(page.getByRole("alert")).toContainText(status === 403 ? "không còn hiệu lực" : "liên hệ nhân viên");
    await expect(page.getByRole("button", { name: "Tham gia và mở thực đơn" })).toHaveCount(0);
    expect(await page.evaluate(key => sessionStorage.getItem(key), sessionKey)).toBeNull();
    await page.getByRole("button", { name: "Chỉ xem thực đơn" }).click();
    await expect(page).toHaveURL(/#customer$/);
    await expect(page.getByText("KHÁCH VÃNG LAI", { exact: true })).toBeVisible();
  });
}

test("a guest cannot turn credentials in the URL into a session", async ({ page }) => {
  await publicStubs(page);
  let posted = 0;
  await page.route("**/api/v1/customer/tables/qr/**", route => {
    posted++;
    return route.fulfill({ status: 400, json: {} });
  });
  await page.goto("/#join-table?" + new URLSearchParams({ qr, token: bearer }));
  await expect(page.getByRole("alert")).toContainText("Thiếu mã mời");
  await expect(page).toHaveURL(/#join-table$/);
  await expect(page.getByRole("button", { name: "Tham gia và mở thực đơn" })).toHaveCount(0);
  expect(posted).toBe(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), sessionKey)).toBeNull();
});

test("Admin opens the selected table and sees a locally generated QR and an invite-only link", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "fixture-table-token"));
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { id: "1", username: "fixture", fullName: "Fixture", role: "ADMIN" } }));
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: { id: "1", username: "fixture", name: "Fixture", role: "ADMIN" } }));
  await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: "1", items: [] } }));
  await page.route("**/api/v1/admin/tables?*", route => route.fulfill({
    json: { items: [{ id: "101", code: "TB001", name: "Bàn TB001", state: "Tốt", status: "ACTIVE", empty: true, version: 0 }],
      total: 1, page: 0, size: 10 },
  }));
  await page.route("**/api/v1/admin/tables/101/guest-session", route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers().authorization).toBe("Bearer fixture-table-token");
    return route.fulfill({ json: { tableId: "101", sessionId: "123", qrPublicId: qr, joinProof: proof,
      joinExpiresAt: new Date(Date.now() + 300000).toISOString(), tableCode: "TB001", tableName: "Bàn TB001" } });
  });

  await page.goto("/#admin-tables");
  await page.getByRole("button", { name: "Chọn bàn TB001" }).click();
  await page.getByRole("button", { name: "Mở phiên / lấy mã mời" }).click();
  await expect(page.getByRole("img", { name: "Mã QR tham gia bàn TB001" })).toHaveAttribute("src", /^data:image\/png;base64,/);
  const field = page.getByRole("textbox", { name: "Liên kết mời vào bàn" });
  const link = new URL(await field.inputValue());
  expect(link.search).toBe("");
  expect(link.hash).toBe(joinHash);
  expect(link.origin).toBe(new URL(page.url()).origin);
  await expect(page.getByRole("link", { name: "Mở trang tham gia" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByText("Đang phục vụ", { exact: true })).toBeVisible();
});

test("joining the same table again never reuses the previous device's order namespace", async ({ page }) => {
  await publicStubs(page);
  await page.addInitScript(key => sessionStorage.setItem(key, JSON.stringify({
    sessionId: "123", token: "A".repeat(43), tableNumber: "42", clientStorageId: "previous-client",
  })), sessionKey);
  await page.route("**/api/v1/customer/tables/qr/" + qr + "/join", route => route.fulfill({
    json: { sessionId: "123", token: bearer, tableNumber: "42", tableName: "Bàn 42", expiresAt: "2030-01-01T00:00:00Z" },
  }));
  await page.goto("/" + joinHash);
  await expect(page.getByRole("button", { name: "Quay lại phiên trước" })).toBeVisible();
  await page.getByRole("button", { name: "Tham gia và mở thực đơn" }).click();
  await expect(page).toHaveURL(/#customer$/);
  const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), sessionKey);
  expect(saved).toMatchObject({ sessionId: "123", token: bearer });
  expect(saved.clientStorageId).toBeTruthy();
  expect(saved.clientStorageId).not.toBe("previous-client");
});
