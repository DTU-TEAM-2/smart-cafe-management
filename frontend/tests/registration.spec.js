import { expect, test } from "@playwright/test";

const registration = {
  username: "signup_fixture",
  email: "signup@example.test",
  password: "Cafe123!",
  confirmPassword: "Cafe123!",
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/home/account", route => route.fulfill({ status: 401, json: {} }));
  await page.route("**/api/v1/home/highlights", route => route.fulfill({ json: { newest: [], mostOrdered: [] } }));
});

async function fillForm(page) {
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(registration.username);
  await page.getByLabel("Email", { exact: true }).fill(registration.email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(registration.password);
  await page.getByLabel("Xác nhận mật khẩu", { exact: true }).fill(registration.confirmPassword);
}

test("registration validates password and confirmation, then waits for OTP verification", async ({ page }) => {
  const requests = [];
  await page.route("**/api/v1/auth/register", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { registrationToken: "browser-registration-fixture" } });
  });
  await page.route("**/api/v1/auth/register/verify", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { message: "Đăng ký tài khoản thành công." } });
  });
  await page.goto("/#register");
  await fillForm(page);
  const password = page.getByLabel("Mật khẩu", { exact: true });
  const confirmPassword = page.getByLabel("Xác nhận mật khẩu", { exact: true });
  await password.fill("Cafe1234");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await expect(password).toHaveAccessibleDescription("Dùng từ 8 đến 64 ký tự, có chữ hoa, số và ký tự đặc biệt.");
  await expect(confirmPassword).toHaveAccessibleDescription("Mật khẩu xác nhận không khớp.");
  expect(requests).toHaveLength(0);
  await password.fill(registration.password);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Xác minh email" })).toBeVisible();
  await expect(page.getByText(registration.email, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Đăng ký thành công" })).toHaveCount(0);
  expect(requests).toEqual([registration]);

  const otp = page.getByLabel("Mã OTP", { exact: true });
  const confirm = page.getByRole("button", { name: "Xác minh và tạo tài khoản" });
  await expect(otp).toBeFocused();
  await confirm.click();
  await expect(otp).toHaveAccessibleDescription(/Nhập mã OTP gồm đúng 6 chữ số\./);
  expect(requests).toHaveLength(1);
  await otp.fill("123456");
  await confirm.click();
  await expect(page.getByRole("heading", { name: "Đăng ký thành công" })).toBeVisible();
  expect(requests[1]).toEqual({ registration, registrationToken: "browser-registration-fixture", otp: "123456" });
  expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBeNull();
  await page.getByRole("button", { name: "Đăng nhập ngay", exact: true }).click();
  await expect(page).toHaveURL(/#login$/);
});

test("resend uses the latest token after cooldown and leaves verification open on delivery failure", async ({ page }) => {
  await page.clock.install();
  let resent = 0;
  await page.route("**/api/v1/auth/register", route => route.fulfill({ json: {
    registrationToken: "first-registration-fixture", retryAfterSeconds: 60,
  } }));
  await page.route("**/api/v1/auth/register/resend", route => {
    expect(route.request().postDataJSON()).toEqual({ registration, registrationToken: "first-registration-fixture" });
    resent++;
    return resent === 1
      ? route.fulfill({ status: 503, json: { detail: "Không thể gửi mã OTP mới.", retryAfterSeconds: 60 } })
      : route.fulfill({ json: { registrationToken: "new-registration-fixture", retryAfterSeconds: 60 } });
  });
  await page.route("**/api/v1/auth/register/verify", route => {
    expect(route.request().postDataJSON().registrationToken).toBe("new-registration-fixture");
    return route.fulfill({ status: 201, json: {} });
  });
  await page.goto("/#register");
  await fillForm(page);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  const resend = page.getByRole("button", { name: /^Gửi lại mã/ });
  await expect(resend).toBeDisabled();
  await page.clock.fastForward(61_000);
  await resend.click();
  await expect(page.getByRole("alert")).toContainText("Không thể gửi mã OTP mới.");
  const otp = page.getByLabel("Mã OTP", { exact: true });
  await expect(otp).toBeEnabled();
  await expect(resend).toBeDisabled();
  await page.clock.fastForward(61_000);
  await resend.click();
  await expect(page.getByRole("status")).toContainText("Mã OTP mới đã được gửi đến");
  await otp.fill("123456");
  await page.getByRole("button", { name: "Xác minh và tạo tài khoản" }).click();
  await expect(page.getByRole("button", { name: "Đăng nhập ngay" })).toBeVisible();
});

test("registration displays server errors on OTP and on the locked email", async ({ page }) => {
  let attempts = 0;
  const locked = "Email bị khóa đăng ký trong 24 giờ kể từ lần nhập sai thứ 5.";
  await page.route("**/api/v1/auth/register", route => attempts < 5
    ? route.fulfill({ json: { registrationToken: "browser-registration-fixture" } })
    : route.fulfill({ status: 429, json: { code: "REGISTRATION_LOCKED", fieldErrors: { email: locked } } }));
  await page.route("**/api/v1/auth/register/verify", route => {
    attempts++;
    return attempts < 5
      ? route.fulfill({ status: 400, json: { fieldErrors: { otp: `Mã OTP không đúng. Bạn còn ${5 - attempts} lần thử.` } } })
      : route.fulfill({ status: 429, json: { code: "REGISTRATION_LOCKED", fieldErrors: { otp: locked } } });
  });
  await page.goto("/#register");
  await fillForm(page);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  const otp = page.getByLabel("Mã OTP", { exact: true });
  const verify = page.getByRole("button", { name: "Xác minh và tạo tài khoản" });
  for (let attempt = 1; attempt <= 5; attempt++) {
    await otp.fill(`99999${attempt}`);
    await verify.click();
    await expect(otp).toHaveAccessibleDescription(attempt < 5 ? new RegExp(`còn ${5 - attempt} lần thử`) : new RegExp(locked));
  }
  await expect(verify).toBeDisabled();
  await expect(page.getByRole("button", { name: "Gửi lại mã", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Quay lại thông tin đăng ký" }).click();
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveAccessibleDescription(locked);
});
