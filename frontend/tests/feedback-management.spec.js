import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const API = "**/api/v1/admin/feedbacks";
const user = { id: "95001", username: "feedback-admin-test", fullName: "Quản lý kiểm thử", email: "admin@example.invalid", role: "ADMIN" };
const rows = [
  { id: "9007199254740993", creator: "Khách A", email: "guest-a@example.invalid", date: "2026-11-19", createdAt: "2026-11-19T05:00:00Z", content: "Đồ uống ngon, phục vụ thân thiện.", rating: 5 },
  { id: "95002", creator: "Khách B", email: "guest-b@example.invalid", date: "2026-11-18", createdAt: "2026-11-18T05:00:00Z", content: "Góp ý về không gian quán.", rating: 4 },
];
const pageData = (content = rows, total = content.length, page = 0) => ({ content, totalElements: total, page, size: 20 });
const evidence = async (page, info, name) => page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });

async function setup(page, role = "ADMIN") {
  await page.addInitScript((value) => {
    sessionStorage.setItem("smart_cafe_token", "synthetic-feedback-test-only");
    sessionStorage.setItem("smart_cafe_user", JSON.stringify(value));
  }, { ...user, role });
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { ...user, role } }));
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: { ...user, role, name: user.fullName } }));
  await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: user.id, items: [] } }));
  await page.route(`${API}?*`, route => route.fulfill({ json: pageData() }));
  await page.route(`${API}/*`, route => {
    const row = rows.find(item => item.id === route.request().url().split("/").pop());
    return route.fulfill({ json: { ...row, images: [] } });
  });
}

test.beforeEach(async ({ page }) => setup(page));

test("Feedback list reuses Admin layout and renders data and row-action columns", async ({ page }, info) => {
  await page.goto("/#admin-feedback");
  await expect(page.getByRole("heading", { name: "Quản lý phản hồi" })).toBeVisible();
  await expect(page.locator(".feedback-management .mfilm-table th[scope=col]")).toHaveText(["Mã", "Khách hàng", "Email", "Ngày gửi", "Nội dung phản hồi", "Thao tác"]);
  await expect(page.getByRole("button", { name: "Xem phản hồi 9007199254740993" })).toBeVisible();
  await expect(page.locator(".feedback-management .mfilm-table")).toContainText("guest-a@example.invalid");
  await evidence(page, info, "01-list");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include(".feedback-management").analyze()).violations).toEqual([]);
});

test("Feedback A to B clears old detail and displays exact selected ID", async ({ page }, info) => {
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  await expect(page.getByRole("dialog")).toContainText("Khách A");
  await expect(page.getByRole("dialog")).toContainText("5/5");
  await evidence(page, info, "02-detail");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Xem phản hồi 95002" }).click();
  await expect(page.getByRole("dialog")).toContainText("Khách B");
  await expect(page.getByRole("dialog")).not.toContainText("Khách A");
  await expect(page.getByText("Khách hàng không đính kèm hình ảnh cho phản hồi này.")).toBeVisible();
});

test("Date and keyword filters query the server and reset clears both", async ({ page }) => {
  const requests = [];
  await page.route(`${API}?*`, route => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(Object.fromEntries(params));
    const data = params.has("q") ? [] : params.has("date") ? [rows[0]] : rows;
    return route.fulfill({ json: pageData(data) });
  });
  await page.goto("/#admin-feedback");
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[1].id}` })).toBeVisible();
  await page.getByLabel("Lọc theo ngày gửi").fill("2026-11-19");
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[1].id}` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` })).toBeVisible();
  await page.getByRole("searchbox", { name: /Tìm nhanh phản hồi/ }).fill("Không có dữ liệu này");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByText("Không tìm thấy phản hồi phù hợp.")).toBeVisible();
  expect(requests.at(-1)).toEqual({page:"0",size:"20",sort:"newest",date:"2026-11-19",q:"Không có dữ liệu này"});
  await page.getByRole("button", { name: "Đặt lại", exact: true }).click();
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[1].id}` })).toBeVisible();
  expect(requests.at(-1)).toEqual({page:"0",size:"20",sort:"newest"});
});

test("Out-of-range dates stay local and valid boundary dates reach the API", async ({ page }) => {
  const requests = [];
  await page.route(`${API}?*`, route => {
    requests.push(Object.fromEntries(new URL(route.request().url()).searchParams));
    return route.fulfill({ json: pageData() });
  });
  await page.goto("/#admin-feedback");
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` })).toBeVisible();
  const date = page.getByLabel("Lọc theo ngày gửi");
  for (const invalid of ["0999-12-31", "9999-01-01"]) {
    await date.fill(invalid);
    await expect(page.locator("#feedback-date-error")).toBeVisible();
    await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  }
  await page.locator("#feedback-sort").selectOption("oldest");
  expect(requests).toEqual([{ page: "0", size: "20", sort: "newest" }]);
  for (const valid of ["1000-01-01", "9998-12-31"]) {
    await date.fill(valid);
    await expect(page.locator("#feedback-date-error")).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` })).toBeVisible();
    expect(requests.at(-1)).toEqual({ page: "0", size: "20", sort: "oldest", date: valid });
  }
});

test("Pagination and sort reset page and selected information", async ({ page }) => {
  const requests = [];
  await page.route(`${API}?*`, route => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(Object.fromEntries(params));
    return route.fulfill({ json: pageData(params.get("page") === "1" ? [rows[1]] : [rows[0]], 21, Number(params.get("page"))) });
  });
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  await expect(page.getByRole("dialog")).toContainText("Khách A");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByRole("button", { name: "Xem phản hồi 95002" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Thứ tự sắp xếp").selectOption("oldest");
  await expect(page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` })).toBeVisible();
  expect(requests.at(-1).page).toBe("0");
  expect(requests.at(-1).sort).toBe("oldest");
});

test("Late detail and list responses cannot overwrite the latest choice", async ({ page }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(`${API}/${rows[0].id}`, async route => { await gate; await route.fulfill({ json: { ...rows[0], images: [] } }).catch(() => {}); });
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  await expect(page.getByText("Đang tải chi tiết phản hồi…")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Xem phản hồi 95002" }).click();
  await expect(page.getByRole("dialog")).toContainText("Khách B");
  release();
  await expect(page.getByRole("dialog")).not.toContainText("Khách A");
  let releaseList;
  const gateList = new Promise(resolve => { releaseList = resolve; });
  await page.route(`${API}?*`, async route => {
    if (new URL(route.request().url()).searchParams.get("date")) { await gateList; await route.fulfill({ json: pageData([rows[0]]) }).catch(() => {}); }
    else await route.fulfill({ json: pageData([rows[1]]) });
  });
  await page.keyboard.press("Escape");
  await page.getByLabel("Lọc theo ngày gửi").fill("2026-11-19");
  await expect(page.getByText("Đang tải phản hồi…")).toBeVisible();
  await page.getByRole("button", { name: /^(Đặt lại|Tải lại phản hồi)$/ }).click();
  await expect(page.locator(".feedback-management .mfilm-table tbody tr")).toContainText("Khách B");
  releaseList();
  await expect(page.locator(".feedback-management .mfilm-table tbody tr")).not.toContainText("Khách A");
});

test("HTTPS image is displayed; invalid URLs and broken private images have fallback", async ({ page }, info) => {
  await page.route(`${API}/${rows[0].id}/images/*/content`, route => route.fulfill({ status: 404, json: {} }));
  await page.route("https://images.example.invalid/feedback.png", route => route.fulfill({ path: "../docs/qa/postman/fixtures/feedback-test.png", contentType: "image/png" }));
  await page.route("https://images.example.invalid/private.png", route => route.fulfill({ status: 403, body: "" }));
  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({ json: { ...rows[0], images: [
    { id: "1", url: "https://images.example.invalid/feedback.png" }, { id: "2", url: "javascript:alert(1)" }, { id: "3", url: "gs://private/image" },
    { id: "4", url: "https://images.example.invalid/private.png" },
  ] } }));
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  const image = page.getByRole("img", { name: "Ảnh đính kèm phản hồi 1", exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.getByText("Ảnh chưa khả dụng hoặc chưa được cấp quyền xem.")).toHaveCount(3);
  await evidence(page, info, "07-image");
});

for (const status of [500, 503]) test(`List ${status} has clear error with no stale data`, async ({ page }) => {
  await page.route(`${API}?*`, route => route.fulfill({ status, json: { detail: "internal-sensitive-details-not-for-display" } }));
  await page.goto("/#admin-feedback");
  await expect(page.locator(".feedback-error")).toBeVisible();
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("internal-sensitive-details-not-for-display")).toHaveCount(0);
});

test("Detail 404 and failed list retry clear selected data", async ({ page }) => {
  await page.route(`${API}/95002`, route => route.fulfill({ status: 404, json: {} }));
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  await expect(page.getByRole("dialog")).toContainText("Khách A");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Xem phản hồi 95002" }).click();
  await expect(page.getByRole("dialog")).toContainText("Không tìm thấy phản hồi.");
  await expect(page.getByRole("dialog")).not.toContainText("Khách A");
  await page.keyboard.press("Escape");
  await page.route(`${API}?*`, route => route.abort());
  await page.getByRole("button", { name: /^(Đặt lại|Tải lại phản hồi)$/ }).click();
  await expect(page.locator(".feedback-error")).toContainText("Không thể tải phản hồi.");
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await page.route(`${API}?*`, route => route.fulfill({ json: pageData([]) }));
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("Chưa có phản hồi.")).toBeVisible();
});

for (const role of ["STAFF", "CUSTOMER"]) test(`${role} cannot open Admin Feedback or request its API`, async ({ page }) => {
  await setup(page, role);
  let reads = 0;
  await page.route(`${API}?*`, route => { reads++; return route.fulfill({ json: pageData() }); });
  await page.goto("/#admin-feedback");
  if (role === "STAFF") await expect(page).toHaveURL(/#staff$/);
  else await expect(page.getByRole("alert")).toContainText("Vui lòng dùng tài khoản có quyền truy cập khu vực quản trị.");
  await expect(page.getByRole("heading", { name: "Quản lý phản hồi" })).toHaveCount(0);
  expect(reads).toBe(0);
});

test("Anonymous cannot open Admin Feedback", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.clear());
  let reads = 0;
  await page.route(`${API}?*`, route => { reads++; return route.fulfill({ json: pageData() }); });
  await page.goto("/#admin-feedback");
  await expect(page).toHaveURL(/#login$/);
  expect(reads).toBe(0);
});

test("List timeout produces a recoverable error without cached rows", async ({ page }) => {
  await page.route(`${API}?*`, () => {});
  await page.goto("/#admin-feedback");
  await expect(page.getByText("Không thể tải phản hồi. Kiểm tra kết nối và thử lại.", { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
});

test("Feedback dialog opens from a row and supports Enter, Space, and focus return", async ({ page }, info) => {
  await page.goto("/#admin-feedback");
  const dialog = page.getByRole("dialog");
  const first = page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` });
  const second = page.getByRole("button", { name: `Xem phản hồi ${rows[1].id}` });
  for (const cell of [rows[1].creator, rows[1].email, rows[1].content]) {
    await page.getByRole("cell", { name: cell, exact: true }).click();
    await expect(dialog).toContainText(rows[1].creator);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await first.press("Enter");
  await expect(dialog).toContainText(rows[0].creator);
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await second.press("Space");
  await expect(dialog).toContainText(rows[1].creator);
  await evidence(page, info, "08-row-activation");
});

test("Admin loads private Firebase image via authenticated backend proxy endpoint", async ({ page }, info) => {
  let authHeader = null;
  await page.route(`${API}/${rows[0].id}/images/img-1/content`, async route => {
    authHeader = route.request().headers()["authorization"];
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
      path: "../docs/qa/postman/fixtures/feedback-test.png",
    });
  });

  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({
    json: {
      ...rows[0],
      images: [
        { id: "img-1", url: "https://storage.googleapis.com/smart-cafe-private/feedback/img-1.png", mimeType: "image/png" }
      ]
    }
  }));

  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();

  const image = page.getByRole("img", { name: "Ảnh đính kèm phản hồi img-1", exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(authHeader).toBe("Bearer synthetic-feedback-test-only");

  await evidence(page, info, "10-private-firebase-proxy");
});

test("Retry reloads only the failed private Feedback image without reloading its detail", async ({ page }) => {
  let detailReads = 0;
  let imageReads = 0;
  let missingReads = 0;
  await page.route(`${API}/${rows[0].id}`, route => {
    detailReads++;
    return route.fulfill({ json: { ...rows[0], images: [{ id: "1" }, { id: "2" }] } });
  });
  await page.route(`${API}/${rows[0].id}/images/1/content`, route => {
    imageReads++;
    if (imageReads === 1) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ path: "../docs/qa/postman/fixtures/feedback-test.png", contentType: "image/png" });
  });
  await page.route(`${API}/${rows[0].id}/images/2/content`, route => {
    missingReads++;
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  const retry = page.getByRole("button", { name: "Thử tải lại ảnh 1", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText("Ảnh chưa khả dụng hoặc chưa được cấp quyền xem.", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Thử tải lại ảnh 2", exact: true })).toHaveCount(0);
  expect(imageReads).toBe(1);
  const detailReadsBeforeRetry = detailReads;
  await retry.click();
  const image = page.getByRole("img", { name: "Ảnh đính kèm phản hồi 1", exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(retry).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: rows[0].creator })).toBeVisible();
  expect({ detailReads, imageReads, missingReads }).toEqual({ detailReads: detailReadsBeforeRetry, imageReads: 2, missingReads: 1 });
});

for (const status of [401, 403]) test(`Retry respects Feedback authorization failure ${status}`, async ({ page }) => {
  let imageReads = 0;
  let fallbackReads = 0;
  const metadataUrl = "https://storage.googleapis.com/smart-cafe-private/feedback/1.png";
  await page.route(metadataUrl, route => {
    fallbackReads++;
    return route.abort();
  });
  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({ json: {
    ...rows[0], images: [{ id: "1", url: metadataUrl }],
  } }));
  await page.route(`${API}/${rows[0].id}/images/1/content`, route => {
    imageReads++;
    return route.fulfill({ status: imageReads === 1 ? 503 : status, json: {} });
  });
  await page.goto("/#admin-feedback");
  await page.getByRole("button", { name: `Xem phản hồi ${rows[0].id}` }).click();
  const retry = page.getByRole("button", { name: "Thử tải lại ảnh 1", exact: true });
  await retry.click();
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await expect(page.getByText("guest-a@example.invalid")).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  expect({ imageReads, fallbackReads }).toEqual({ imageReads: 2, fallbackReads: 0 });
});

test("Detail 401 expires session, clears list PII and shows login prompt", async ({ page }) => {
  await page.goto("/#admin-feedback");
  await expect(page.locator(".feedback-management .mfilm-table")).toContainText("guest-a@example.invalid");

  // Revoke token / simulate 401 on detail request
  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({
    status: 401,
    json: { title: "Unauthorized", status: 401, detail: "Phiên đăng nhập đã hết hạn." }
  }));

  // Click row 1
  await page.getByRole("cell", { name: rows[0].creator, exact: true }).click();

  // List PII must be completely cleared from DOM
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await expect(page.locator("text=guest-a@example.invalid")).toHaveCount(0);

  // Auth session in storage must be expired
  const token = await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"));
  expect(token).toBeFalsy();
});

test("Late 401 from old session does not log out fresh session", async ({ page }) => {
  let releaseOldDetail;
  const oldGate = new Promise(resolve => { releaseOldDetail = resolve; });

  await page.route(`${API}/${rows[0].id}`, async route => {
    if (route.request().headers().authorization === "Bearer fresh-token-session-b") {
      return route.fulfill({ json: { ...rows[0], images: [] } });
    }
    await oldGate;
    await route.fulfill({ status: 401, json: { title: "Unauthorized" } }).catch(() => {});
  });

  await page.goto("/#admin-feedback");
  await expect(page.locator(".feedback-management .mfilm-table")).toContainText("guest-a@example.invalid");

  // Click row 1 while detail is delayed
  await page.getByRole("cell", { name: rows[0].creator, exact: true }).click();

  // Now simulate user logging in fresh as session B (generation + 1)
  await page.evaluate(() => {
    sessionStorage.setItem("smart_cafe_token", "fresh-token-session-b");
    sessionStorage.setItem("smart_cafe_user", JSON.stringify({ id: "95001", role: "ADMIN", fullName: "Admin B" }));
    window.dispatchEvent(new CustomEvent("smart-cafe-auth-change"));
  });

  // Release old delayed 401
  releaseOldDetail();

  // The fresh token must NOT be cleared by the delayed 401 of the previous session
  await page.waitForTimeout(200);
  const currentToken = await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"));
  expect(currentToken).toBe("fresh-token-session-b");
});

test("List 401 expires the current session and removes feedback data", async ({ page }) => {
  await page.route(`${API}?*`, route => route.fulfill({ status: 401, json: {} }));
  await page.goto("/#admin-feedback");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBeNull();
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
});

test("List 403 keeps the feedback screen blocked after verifying the same admin", async ({ page }) => {
  let attempts = 0;
  await page.route(`${API}?*`, route => { attempts++; return route.fulfill({ status: 403, json: {} }); });
  await page.goto("/#admin-feedback");
  await expect(page.getByRole("button", { name: "Xác minh lại quyền" })).toBeVisible();
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  expect(attempts).toBe(1);
});

test("Detail 403 clears the list and re-verifies the role without expiring a valid session", async ({ page }) => {
  let role = "ADMIN";
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { ...user, role } }));
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: { ...user, role, name: user.fullName } }));
  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({ status: 403, json: {} }));
  await page.goto("/#admin-feedback");
  await expect(page.locator(".feedback-management .mfilm-table")).toContainText(rows[0].email);
  const verified = page.waitForResponse(response =>
    response.url().endsWith("/api/v1/auth/me") && response.ok());
  role = "STAFF";
  await page.getByRole("cell", { name: rows[0].email }).click();
  expect((await (await verified).json()).role).toBe("STAFF");
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await expect(page.getByText(rows[0].email, { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBe("synthetic-feedback-test-only");
});

test("Image 403 removes feedback data without falling back to an external URL", async ({ page }) => {
  const external = "https://images.example.invalid/forbidden.png";
  const outbound = [];
  page.on("request", request => { if (request.url() === external) outbound.push(request.url()); });
  await page.route(external, route => route.abort());
  await page.route(`${API}/${rows[0].id}`, route => route.fulfill({ json: { ...rows[0], images: [{ id: "1", url: external }] } }));
  await page.route(`${API}/${rows[0].id}/images/1/content`, route => route.fulfill({ status: 403, json: {} }));
  await page.goto("/#admin-feedback");
  await page.getByRole("cell", { name: rows[0].email }).click();
  await expect(page.getByRole("button", { name: "Xác minh lại quyền" })).toBeVisible();
  await expect(page.locator(".feedback-management .mfilm-table")).toHaveCount(0);
  await expect(page.getByText(rows[0].email, { exact: true })).toHaveCount(0);
  expect(outbound).toEqual([]);
});
