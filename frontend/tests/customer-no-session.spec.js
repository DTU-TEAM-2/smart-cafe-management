import { expect, test } from "@playwright/test";

test("a guest without a table session can browse but cannot send orders or service requests", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.url().includes("/api/v1/customer/")
        && (request.method() !== "GET" || request.url().includes("/csrf"))) {
      writes.push(request.method() + " " + new URL(request.url()).pathname);
    }
  });
  await page.route("**/api/v1/customer/menu/categories", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/customer/menu/items?*", route => route.fulfill({
    json: { content: [{ id: "1", name: "Bạc xỉu", price: "35000", available: true }], totalElements: 1, page: 0, size: 20 },
  }));
  await page.goto("/#customer");
  await expect(page.getByText(/Chưa có phiên phục vụ tại bàn/)).toBeVisible();
  await page.getByRole("button", { name: "Thêm Bạc xỉu vào giỏ hàng", exact: true }).click();
  await page.getByRole("button", { name: /Giỏ hàng/ }).click();
  await page.getByRole("button", { name: /GỬI ĐƠN ĐẶT MÓN/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Giỏ hàng vẫn còn/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "THỬ LẠI", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "ĐÓNG" }).click();
  await expect(page.getByRole("button", { name: "Giỏ hàng, 1 món" })).toBeVisible();

  await page.getByRole("button", { name: "Dịch vụ và gọi phục vụ" }).click();
  for (const action of ["GỌI PHỤC VỤ NGAY", "YÊU CẦU HÓA ĐƠN"]) {
    await page.getByRole("button", { name: action }).click();
    await expect(dialog.getByText(/chưa có phiên phục vụ tại bàn/)).toBeVisible();
    await dialog.getByRole("button", { name: "ĐÓNG" }).click();
  }
  expect(writes).toEqual([]);
});

test("a customer can use Esc and Tab in a service result without losing their place", async ({ page }) => {
  await page.route("**/api/v1/customer/menu/categories", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/customer/menu/items?*", route => route.fulfill({
    json: { content: [], totalElements: 0, page: 0, size: 20 },
  }));
  await page.goto("/#customer");
  await page.getByRole("button", { name: "Dịch vụ và gọi phục vụ" }).click();
  const trigger = page.getByRole("button", { name: "GỌI PHỤC VỤ NGAY", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Chưa xác thực bàn" });
  const close = dialog.getByRole("button", { name: "ĐÓNG", exact: true });
  await expect(dialog).toHaveAccessibleDescription(/chưa có phiên phục vụ tại bàn/);
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
