import { expect, test } from "@playwright/test";
import { expectFieldContrast } from "./field-contrast.js";

test.describe("DT2-2 Authentication layouts and flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/home/account", route =>
      route.fulfill({ status: 401, json: {} })
    );
    await page.route("**/api/v1/home/highlights", route =>
      route.fulfill({ json: { newest: [], mostOrdered: [] } })
    );
  });

  test("Login page renders Figma sidebar and form with brand assets", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/#login");

    // Check Atmospheric Story Side components (Image 2)
    await expect(page.locator(".login-story-side")).toBeVisible();
    await expect(page.locator(".login-story-eyebrow")).toContainText("LECKER COFFEE CAFE");
    await expect(page.locator(".login-story-title")).toContainText("Một tách cà phê.");
    await expect(page.locator(".login-story-desc")).toHaveText("Chào mừng bạn trở lại với LECKER.");

    // Check Form elements & Brand Header
    await expect(page.locator(".auth-brand-tag")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Đăng nhập", exact: true })).toBeVisible();
    await expect(page.getByLabel("Tên đăng nhập", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Mật khẩu", { exact: true })).toBeVisible();
    for (const label of ["Tên đăng nhập", "Mật khẩu"]) {
      const field = page.getByLabel(label, { exact: true });
      await field.blur();
      await expectFieldContrast(field, ".auth-content");
      await field.focus();
      await expectFieldContrast(field, ".auth-content");
    }
    await expect(page.getByRole("button", { name: "Đăng nhập", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Hủy", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "← Về trang chủ", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Quên mật khẩu?", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đăng ký (Chưa khả dụng)", exact: true })).toBeVisible();

    // Verify submit button is reachable and not clipped
    const submitBtn = page.getByRole("button", { name: "Đăng nhập", exact: true });
    await expect(submitBtn).toBeVisible();
  });

  test("Forgot password validates email format and navigates to OTP", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/#forgot-password");

    await expect(page.locator(".auth-sidebar")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Quên mật khẩu", exact: true })).toBeVisible();
    await expect(page.getByText("Bước 01 / 03 · Khôi phục tài khoản")).toBeVisible();

    // Invalid email validation (Frame 57:139)
    await page.getByLabel("Địa chỉ Email", { exact: true }).fill("not-an-email");
    await page.getByRole("button", { name: "Gửi mã OTP" }).click();
    await expect(page.getByRole("alert")).toContainText("Địa chỉ email không đúng định dạng.");

    // Successful submission (Frame 57:238)
    await page.route("**/api/v1/auth/forgot-password", route =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Mã OTP đã được gửi.",
          challengeId: "test-challenge-figma",
          cooldownSeconds: 60,
          expiresInSeconds: 600,
        }),
      })
    );

    await page.getByLabel("Địa chỉ Email", { exact: true }).fill("valid@smartcafe.vn");
    await page.getByRole("button", { name: "Gửi mã OTP" }).click();

    await expect(page).toHaveURL(/#verify-otp/);
    await expect(page.getByRole("heading", { name: "Nhập mã OTP", exact: true })).toBeVisible();
  });

  test("OTP page renders 6 individual boxes and handles input", async ({ page, isMobile }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install();
    if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
    await page.route("**/api/v1/auth/forgot-password", route =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          message: "OTP sent",
          challengeId: "test-challenge-123",
          cooldownSeconds: 60,
          expiresInSeconds: 600,
        }),
      })
    );

    await page.goto("/#forgot-password");
    const longEmail = `${"a".repeat(64)}@example.test`;
    await page.getByLabel("Địa chỉ Email", { exact: true }).fill(longEmail);
    await page.getByRole("button", { name: "Gửi mã OTP" }).click();
    await expect(page).toHaveURL(/#verify-otp/);

    // Verify 6 OTP visual boxes (Frame 5:24)
    const boxes = page.locator(".otp-box");
    await expect(boxes).toHaveCount(6);
    await expect(boxes.last()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const otpInput = page.getByLabel("Mã xác minh 6 số", { exact: true });
    await expect(otpInput).toBeEditable();
    await expect(otpInput).toHaveValue("");
    await otpInput.blur();
    await expect(page.locator(".otp-box.is-active")).toHaveCount(0);
    for (const box of await boxes.all()) await expectFieldContrast(box, ".auth-content");

    await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1366, height: 768 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath("verify-otp-evidence.png"), fullPage: true, scale: "css" });

    await otpInput.focus();
    await expect(boxes.first()).toHaveClass(/is-active/);
    for (const box of await boxes.all()) await expectFieldContrast(box, ".auth-content");
    await otpInput.fill("654321");

    // Verify boxes display the digits
    await expect(boxes.nth(0)).toHaveText("6");
    await expect(boxes.nth(1)).toHaveText("5");
    await expect(boxes.nth(2)).toHaveText("4");
    await expect(boxes.nth(3)).toHaveText("3");
    await expect(boxes.nth(4)).toHaveText("2");
    await expect(boxes.nth(5)).toHaveText("1");
    for (const box of await boxes.all()) await expectFieldContrast(box, ".auth-content");

    const recipient = page.getByText(longEmail, { exact: true });
    await expect(recipient).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 769, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      const fits = await recipient.evaluate(element => {
        const card = element.closest(".auth-card").getBoundingClientRect();
        const container = element.closest(".otp-target-email").getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = [...range.getClientRects()];
        return lines.length > 0 && lines.every(line =>
          line.left >= Math.max(card.left, container.left) - 1
          && line.right <= Math.min(card.right, container.right) + 1
          && line.top >= Math.max(card.top, container.top) - 1
          && line.bottom <= Math.min(card.bottom, container.bottom) + 1);
      });
      expect(fits, `entire OTP recipient is visible at ${width}px`).toBe(true);
    }

    await page.route("**/api/v1/auth/verify-otp", route =>
      route.fulfill({ status: 400, json: { message: "Mã OTP không chính xác." } })
    );
    await page.getByRole("button", { name: "Xác minh OTP", exact: true }).click();
    await expect(otpInput).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(".otp-box.is-error")).toHaveCount(6);
    for (const box of await boxes.all()) await expectFieldContrast(box, ".auth-content");

    await page.clock.fastForward(600_000);
    await expect(otpInput).toBeDisabled();
    await expect(page.getByText("Mã OTP đã hết hạn", { exact: true })).toBeVisible();
    await expect(boxes.first()).toHaveCSS("opacity", "0.65");
  });

  test("forgot-password placeholder and empty input boundary meet contrast thresholds", async ({ page, isMobile }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/#forgot-password");
    const input = page.getByLabel("Địa chỉ Email", { exact: true });
    const captureSize = isMobile ? { width: 390, height: 844 } : { width: 1366, height: 768 };
    await page.setViewportSize(captureSize);
    await expect(input).toBeVisible();
    await input.blur();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath("forgot-password-evidence.png"), fullPage: true, scale: "css" });
    for (const width of [320, 390, 769, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      for (const focused of [false, true]) {
        if (focused) await input.focus();
        else await input.blur();
        await expectFieldContrast(input, ".auth-content", { placeholder: true });
      }
    }
  });
  test("Reset password validates password match and renders success state", async ({ page, isMobile }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route(/\/api\/v1\/auth\/verify-reset-token/, route =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ valid: true, email: "user@smartcafe.vn" }),
      })
    );

    await page.goto("/#reset-password?token=valid-figma-token");
    await expect(page.getByRole("heading", { name: "Đặt lại mật khẩu", exact: true })).toBeVisible();
    for (const label of ["Mật khẩu mới", "Xác nhận mật khẩu mới"]) {
      const field = page.getByLabel(label, { exact: true });
      await field.blur();
      await expectFieldContrast(field, ".auth-content");
      await field.focus();
      await expectFieldContrast(field, ".auth-content");
    }
    if (isMobile) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("reset-password-mobile.png"), fullPage: true });
    }

    // Password mismatch validation (Frame 57:187)
    await page.getByLabel("Mật khẩu mới", { exact: true }).fill("Password@123");
    await page.getByLabel("Xác nhận mật khẩu mới", { exact: true }).fill("Password@999");
    await page.getByRole("button", { name: "Cập nhật mật khẩu" }).click();
    await expect(page.getByRole("alert")).toContainText("Xác nhận mật khẩu không khớp.");

    // Successful reset (Frame 57:206)
    await page.route("**/api/v1/auth/reset-password", route =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ message: "Mật khẩu đã được cập nhật thành công!" }),
      })
    );

    await page.getByLabel("Xác nhận mật khẩu mới", { exact: true }).fill("Password@123");
    await page.getByRole("button", { name: "Cập nhật mật khẩu" }).click();

    // Verify Frame 57:206 success view
    await expect(page.getByRole("heading", { name: "Đổi mật khẩu thành công!" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Đăng nhập ngay" })).toBeVisible();
  });

  test("Register shows its unavailable notice immediately without collecting personal data", async ({ page }) => {
    const mutations = [];
    page.on("request", request => {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push(request.url());
    });
    await page.goto("/#register");
    await expect(page.locator(".auth-sidebar")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Đăng ký tài khoản", exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(
      "Đăng ký tài khoản trực tuyến hiện chưa khả dụng. Vui lòng đăng nhập bằng tài khoản hiện có hoặc liên hệ nhân viên quán để được hỗ trợ."
    );
    await expect(page.locator("main input, main textarea, main select, main form")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /ĐĂNG KÝ & NHẬN OTP|KÍCH HOẠT TÀI KHOẢN/i })).toHaveCount(0);
    await expect(page.getByText(/Xem Frame|Xem thử màn|Verify Demo|Preview OTP/i)).toHaveCount(0);
    await page.getByRole("button", { name: "QUAY VỀ ĐĂNG NHẬP", exact: true }).click();
    await expect(page).toHaveURL(/#login$/);
    await expect(page.getByRole("heading", { name: "Đăng nhập", exact: true })).toBeVisible();
    expect(mutations).toEqual([]);
  });

  test("Login identifies registration as unavailable and keeps working navigation", async ({ page }) => {
    await page.goto("/#login");
    const registration = page.getByRole("link", { name: "Đăng ký (Chưa khả dụng)", exact: true });
    await expect(registration).toContainText("Chưa khả dụng");
    await registration.click();
    await expect(page).toHaveURL(/#register$/);
    await expect(page.getByRole("status")).toContainText("Đăng ký tài khoản trực tuyến hiện chưa khả dụng.");
    await page.getByRole("link", { name: "← Về trang chủ", exact: true }).click();
    await expect(page).toHaveURL(/#top$/);
  });

  for (const legacyRoute of ["#register/verify", "#register-verify", "#register?step=verify&challengeId=legacy"]) {
    test(`legacy registration route ${legacyRoute} cannot activate an account`, async ({ page }) => {
      const mutations = [];
      page.on("request", request => {
        if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push(request.url());
      });
      await page.goto(`/${legacyRoute}`);
      await expect(page.getByRole("status")).toContainText("Đăng ký tài khoản trực tuyến hiện chưa khả dụng.");
      await expect(page.locator("main input, main form")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Xác minh tài khoản", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "KÍCH HOẠT TÀI KHOẢN", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "QUAY VỀ ĐĂNG NHẬP", exact: true }).click();
      await expect(page).toHaveURL(/#login$/);
      expect(mutations).toEqual([]);
    });
  }

  test("Direct access to verify without valid challenge shows clean invalid session notice", async ({ page }) => {
    await page.setViewportSize({ width: 769, height: 1024 });
    await page.goto("/#verify-otp");
    const heading = page.getByRole("heading", { name: "Phiên xác minh đã kết thúc", exact: true });
    await expect(heading).toBeVisible();
    await expect.poll(() => heading.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const bounds = element.getBoundingClientRect();
      return [...range.getClientRects()].every(line => line.left >= bounds.left - 1 && line.right <= bounds.right + 1);
    })).toBe(true);
    await expect(page.getByLabel("Mã xác minh 6 số", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Bắt đầu lại", exact: true }).click();
    await expect(page).toHaveURL(/#forgot-password$/);
  });

  test("Desktop responsive verification (1920x1080, 1440x900, 1366x768, 1280x800) with screenshots", async ({ page }, testInfo) => {
    test.setTimeout(90000);
    const desktopViewports = [
      { name: "desktop-1920x1080", width: 1920, height: 1080 },
      { name: "desktop-1440x900", width: 1440, height: 900 },
      { name: "desktop-1366x768", width: 1366, height: 768 },
      { name: "desktop-1280x800", width: 1280, height: 800 },
    ];

    const routes = [
      { path: "/#login", label: "login" },
      { path: "/#register", label: "register" },
      { path: "/#forgot-password", label: "forgot-password" },
    ];

    for (const vp of desktopViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const r of routes) {
        await page.goto(r.path);

        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(hasOverflow, `Horizontal overflow on ${r.label} at ${vp.name}`).toBe(false);

        await expect(page.locator(".auth-card")).toBeVisible();

        if (r.label === "register") {
          const submitBtn = page.getByRole("button", { name: "QUAY VỀ ĐĂNG NHẬP", exact: true });
          await expect(page.getByRole("status")).toContainText("Đăng ký tài khoản trực tuyến hiện chưa khả dụng.");
          await submitBtn.scrollIntoViewIfNeeded();
          await expect(submitBtn).toBeVisible();
        }

        if (vp.name === "desktop-1366x768" || vp.name === "desktop-1920x1080") {
          const filename = `${r.label}_${vp.name}.png`;
          await page.screenshot({
            path: testInfo.outputPath(filename),
            fullPage: false,
          });
        }
      }
    }
  });

  test("Tablet responsive verification (1024x768, 768x1024) with screenshots", async ({ page }, testInfo) => {
    test.setTimeout(60000);
    const tabletViewports = [
      { name: "tablet-1024x768", width: 1024, height: 768 },
      { name: "tablet-768x1024", width: 768, height: 1024 },
    ];

    const routes = [
      { path: "/#login", label: "login" },
      { path: "/#register", label: "register" },
      { path: "/#forgot-password", label: "forgot-password" },
    ];

    for (const vp of tabletViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const r of routes) {
        await page.goto(r.path);

        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(hasOverflow, `Horizontal overflow on ${r.label} at ${vp.name}`).toBe(false);

        await expect(page.locator(".auth-card")).toBeVisible();

        if (vp.name === "tablet-768x1024") {
          const filename = `${r.label}_${vp.name}.png`;
          await page.screenshot({
            path: testInfo.outputPath(filename),
            fullPage: false,
          });
        }
      }
    }
  });

  test("Mobile responsive verification (430x932, 390x844, 375x812, 360x800) with screenshots", async ({ page }, testInfo) => {
    test.setTimeout(90000);
    const mobileViewports = [
      { name: "mobile-430x932", width: 430, height: 932 },
      { name: "mobile-390x844", width: 390, height: 844 },
      { name: "mobile-375x812", width: 375, height: 812 },
      { name: "mobile-360x800", width: 360, height: 800 },
    ];

    const routes = [
      { path: "/#login", label: "login" },
      { path: "/#register", label: "register" },
      { path: "/#forgot-password", label: "forgot-password" },
    ];

    for (const vp of mobileViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const r of routes) {
        await page.goto(r.path);

        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(hasOverflow, `Horizontal overflow on ${r.label} at ${vp.name}`).toBe(false);

        const card = page.locator(".auth-card");
        await expect(card).toBeVisible();

        const brand = card.locator(".auth-sidebar-mobile-brand");
        const formPanel = card.locator(".auth-content");
        await expect(brand).toBeVisible();
        const brandBox = await brand.boundingBox();
        const formBox = await formPanel.boundingBox();
        expect(formBox.y).toBeGreaterThanOrEqual(brandBox.y + brandBox.height);
        expect(formBox.width).toBeCloseTo(brandBox.width, 0);

        if (r.label === "login") {
          await expect(page.getByLabel(/Tên đăng nhập/)).toHaveValue("");
          await expect(page.getByLabel(/Tên đăng nhập/)).not.toHaveAttribute("placeholder");

          const loginBtn = page.getByRole("button", { name: /ĐĂNG NHẬP/i });
          await expect(loginBtn).toBeVisible();
          await expect(loginBtn).toBeInViewport();

          const registerLink = page.getByRole("link", { name: /Đăng ký/i });
          await expect(registerLink).toBeVisible();
          await expect(registerLink).toBeInViewport();

          // On mobile 390x844, ensure entire login card is visible without vertical scroll
          if (vp.name === "mobile-390x844") {
            const cardBox = await card.boundingBox();
            expect(cardBox).not.toBeNull();
            expect(cardBox.height).toBeLessThan(vp.height);
          }
        }

        if (r.label === "register") {
          const submitBtn = page.getByRole("button", { name: "QUAY VỀ ĐĂNG NHẬP", exact: true });
          await expect(page.getByRole("status")).toContainText("Đăng ký tài khoản trực tuyến hiện chưa khả dụng.");
          await submitBtn.scrollIntoViewIfNeeded();
          await expect(submitBtn).toBeVisible();
        }

        if (vp.name === "mobile-390x844" || vp.name === "mobile-375x812" || vp.name === "mobile-360x800") {
          const filename = `${r.label}_${vp.name}.png`;
          await page.screenshot({
            path: testInfo.outputPath(filename),
            fullPage: false,
          });
        }
      }
    }
  });
});
