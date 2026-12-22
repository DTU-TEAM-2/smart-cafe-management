import { expect, test } from "@playwright/test";

const KEY = "lecker_customer_session";
const CHECKOUT = "lecker_customer_checkout:123:expiry-fixture";
const ITEM = { id: "1", name: "Bạc xỉu", price: "35000", available: true };
const ended = {
  type: "about:blank", title: "Không thể thực hiện yêu cầu", status: 401,
  detail: "Quyền truy cập phiên không hợp lệ hoặc đã hết hạn.",
};
const previous = {
  idempotencyKey: "old-order-fixture",
  payload: [{ menuItemId: "1", quantity: 1, expectedUnitPrice: "35000", cartLineId: "line-1" }],
};

async function fixture(page, expiresAt, attempt = null) {
  await page.addInitScript(({ key, checkout, expiresAt, item, attempt }) => {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, JSON.stringify({
      sessionId: "123", token: "E".repeat(43), tableNumber: "42",
      clientStorageId: "expiry-fixture", expiresAt,
    }));
    sessionStorage.setItem(checkout, JSON.stringify({
      cart: [{ item, quantity: 1, lineId: "line-1" }], orders: [], attempt,
    }));
  }, { key: KEY, checkout: CHECKOUT, expiresAt, item: ITEM, attempt });
  await page.route("**/api/v1/home/account", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/api/v1/customer/menu/categories", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/customer/menu/items?*", route => route.fulfill({
    json: { content: [ITEM], totalElements: 1, page: 0, size: 20 },
  }));
  await page.route("**/api/v1/customer/menu/items/1", route => route.fulfill({ json: ITEM }));
  await page.route("**/api/v1/customer/csrf", route => route.fulfill({
    json: { headerName: "X-CSRF-TOKEN", token: "fixture" },
  }));
}
const inAnHour = () => new Date(Date.now() + 3600000).toISOString();

test("expiring table keeps the cart, leaves menu and feedback readable, and blocks service writes", async ({ page }) => {
  const initial = new Date("2026-12-01T12:00:00Z");
  await page.clock.install({ time: initial });
  await fixture(page, new Date(initial.getTime() + 20000).toISOString(), previous);
  const touched = [];
  page.on("request", request => {
    if (request.url().includes("/api/v1/customer/csrf") || request.url().includes("/api/v1/customer/sessions/")) touched.push(request.url());
  });

  await page.goto("/#customer");
  await expect(page.getByText("BÀN 42", { exact: true })).toBeVisible();
  await page.clock.fastForward(21000);
  await expect(page.getByText("Phiên phục vụ đã hết hạn.", { exact: true })).toBeVisible();
  await expect(page.getByText("CHỈ XEM THỰC ĐƠN", { exact: true })).toBeVisible();
  await expect(page.getByText("Bạc xỉu", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Giỏ hàng/ }).click();
  await expect(page.getByRole("button", { name: "PHIÊN KHÔNG CÒN HIỆU LỰC", exact: true })).toBeDisabled();
  await expect(page.getByText(/Đơn trước chưa có kết quả. Hãy nhờ nhân viên kiểm tra/)).toBeVisible();
  await expect(page.getByText("Bạc xỉu", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Dịch vụ và gọi phục vụ" }).click();
  await expect(page.getByRole("button", { name: "GỌI PHỤC VỤ NGAY" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "YÊU CẦU HÓA ĐƠN" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "GỬI Ý KIẾN ĐÓNG GÓP" })).toBeEnabled();
  expect(touched).toEqual([]);
});

test("confirmed ended session removes retry while preserving unresolved order and survives reload", async ({ page }) => {
  await fixture(page, inAnHour(), previous);
  let calls = 0;
  await page.route("**/api/v1/customer/sessions/123/orders", route => {
    calls++;
    expect(route.request().headers()["idempotency-key"]).toBe(previous.idempotencyKey);
    return route.fulfill({ status: 401, contentType: "application/problem+json", json: ended });
  });
  await page.goto("/#customer");
  await page.getByRole("button", { name: /Giỏ hàng/ }).click();
  await page.getByRole("button", { name: "GỬI LẠI ĐƠN CHỜ" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Phiên phục vụ đã kết thúc", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Nhờ nhân viên kiểm tra đơn trước khi đặt lại/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "THỬ LẠI", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "ĐÓNG" }).click();
  const persisted = await page.evaluate(({ session, checkout }) => {
    return [JSON.parse(sessionStorage.getItem(session)), JSON.parse(sessionStorage.getItem(checkout))];
  }, { session: KEY, checkout: CHECKOUT });
  expect(persisted[0].ended).toBe(true);
  expect(persisted[1].attempt).toEqual(previous);
  expect(persisted[1].cart).toHaveLength(1);
  await page.reload();
  await expect(page.getByText("Phiên phục vụ đã kết thúc.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Giỏ hàng/ }).click();
  await expect(page.getByRole("button", { name: "PHIÊN KHÔNG CÒN HIỆU LỰC" })).toBeDisabled();
  expect(calls).toBe(1);
});

for (const status of [401, 403]) {
  test("unrelated HTTP " + status + " still allows retry; does not end the guest session", async ({ page }) => {
    await fixture(page, inAnHour(), previous);
    await page.route("**/api/v1/customer/sessions/123/orders", route => route.fulfill({
      status, contentType: "application/problem+json", json: { status, title: "Yêu cầu chưa được xác minh" },
    }));
    await page.goto("/#customer");
    await page.getByRole("button", { name: /Giỏ hàng/ }).click();
    await page.getByRole("button", { name: "GỬI LẠI ĐƠN CHỜ" }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "THỬ LẠI", exact: true })).toBeVisible();
    expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).ended, KEY)).toBeUndefined();
  });
}

test("service authorization confirms the table session ended, but does not block menu browsing", async ({ page }) => {
  await fixture(page, inAnHour());
  await page.route("**/api/v1/customer/sessions/123/waiter-requests", route => route.fulfill({
    status: 401, contentType: "application/problem+json", json: ended,
  }));
  await page.goto("/#customer");
  await page.getByRole("button", { name: "Dịch vụ và gọi phục vụ" }).click();
  await page.getByRole("button", { name: "GỌI PHỤC VỤ NGAY" }).click();
  const dialog = page.getByRole("dialog", { name: "Phiên phục vụ đã kết thúc" });
  await expect(dialog.getByRole("button", { name: "THỬ LẠI", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "ĐÓNG" }).click();
  await expect(page.getByRole("button", { name: "YÊU CẦU HÓA ĐƠN" })).toBeDisabled();
  await page.getByRole("button", { name: "Thực đơn", exact: true }).click();
  await expect(page.getByText("Bạc xỉu", { exact: true })).toBeVisible();
});
