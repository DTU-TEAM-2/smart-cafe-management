import { expect, test } from "@playwright/test";

for (const role of ["ADMIN", "STAFF"]) {
  test(role + " dashboard cards fit a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const identity = { id: 1, username: "u".repeat(64), fullName: "N".repeat(160), role, status: "ACTIVE" };
    await page.route("**/api/v1/auth/login", route => route.fulfill({
      json: { accessToken: "dashboard-ui-fixture", tokenType: "Bearer", expiresIn: 600, user: identity },
    }));
    await page.route("**/api/v1/auth/me", route => route.fulfill({ json: identity }));
    await page.route("**/api/v1/home/account", route => route.request().headers().authorization
      ? route.fulfill({ json: { id: "1", username: identity.username, name: identity.fullName, role } })
      : route.fulfill({ status: 401, json: {} }));
    await page.route("**/api/v1/home/highlights", route => route.fulfill({ json: { newest: [], mostOrdered: [] } }));
    await page.route("**/api/v1/sales/tables", route => route.fulfill({ json: [] }));

    await page.goto("/#login");
    await page.getByLabel("Tên đăng nhập", { exact: true }).fill("fixture-user");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture@123");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    const heading = role === "STAFF" ? "Bảng Phục Vụ Nhân Viên" : "Bảng Điều Khiển Quản Lý";
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const card = page.getByRole("heading", { name: role === "STAFF" ? /Tiếp nhận Gọi món/ : /Quản lý Nhân viên/ }).locator("..");
    expect(await card.evaluate(node => node.getBoundingClientRect().right - node.parentElement.getBoundingClientRect().right)).toBeLessThanOrEqual(1);
    if (role === "STAFF") {
      await card.getByRole("link", { name: "Mở bán hàng theo bàn" }).click();
      await expect(page).toHaveURL(/#sale$/);
      await expect(page.getByRole("heading", { name: "Trạng thái bàn", exact: true })).toBeVisible();
    }
  });
}
