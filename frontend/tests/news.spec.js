import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// UI-only HTTP fixtures; the local end-to-end report separately exercises the real issuer and MySQL.
const newsPixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const fixture = { id: "9007199254740993", title: "Những ngày thơm hương cà phê", summary: "Câu chuyện từ quầy bar LECKER.", body: "Dòng thứ nhất.\nDòng thứ hai.",
  status: "PUBLISHED", slug: "ca-phe", authorName: "LECKER", authorId: "1", audiences: ["STAFF", "CUSTOMER"], images: [],
  publishedAt: "2026-11-11T01:00:00Z", createdAt: "2026-11-11T01:00:00Z", version: 0 };
const firstPage = [fixture, ...Array.from({ length: 5 }, (_, index) => ({
  ...fixture, id: String(index + 2), title: `Bài viết ${index + 2}`,
}))];

function writeResponse(body, version = 0) {
  const { imageMediaIds, slug, ...fields } = body;
  return {
    json: { ...fixture, ...fields, slug: slug ?? fixture.slug, version,
      images: imageMediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder, secureUrl: `/api/v1/news/images/${mediaId}` })) },
    headers: { ETag: `"${version}"` },
  };
}

async function setup(page, role = "ADMIN", { error = false, empty = false } = {}) {
  await page.addInitScript(() => sessionStorage.setItem("smart_cafe_token", "isolated-ui-fixture-token"));
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { id: 1, username: "ui-fixture", role } }));
  await page.route("**/api/v1/home/account", route => route.fulfill({ json: { id: "1", name: "Tài khoản kiểm thử", username: "ui-fixture", role } }));
  await page.route("**/api/v1/home/highlights", route => route.fulfill({ json: { newest: [], mostOrdered: [] } }));
  await page.route("**/api/v1/home/notifications", route => route.fulfill({ json: { recipientId: "1", items: [] } }));
  await page.routeWebSocket("**/api/v1/news/events", ws => ws.onMessage(() => ws.send(JSON.stringify({ type: "READY" }))));
  await page.route("**/api/v1/news?*", route => route.fulfill({ status: error ? 503 : 200,
    json: error ? {} : { content: empty ? [] : [fixture], totalElements: empty ? 0 : 1, totalPages: empty ? 0 : 1, last: true, page: 0, size: 6 } }));
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.fulfill({ json: fixture, headers: { ETag: '"0"' } }));
}

test("admin creates news with explicit recipients and safe text content", async ({ page }) => {
  await setup(page);
  let posted;
  await page.route("**/api/v1/news", async route => {
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 201, ...writeResponse(posted) });
  });
  await page.goto("/#news");
  await page.getByRole("link", { name: "Viết tin mới" }).click();
  await expect(page.getByRole("button", { name: "Xóa bài viết", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page.getByText("Chọn ít nhất một nhóm người nhận.", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Câu chuyện mới");
  await page.getByLabel("Nội dung", { exact: false }).fill("<script>window.__unsafe = true</script>");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await page.getByRole("checkbox", { name: /Khách hàng/ }).check();
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("PUBLISHED");
  await page.getByRole("button", { name: "Đăng tin", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(posted.audiences).toEqual(["STAFF", "CUSTOMER"]);
  expect(posted.status).toBe("PUBLISHED");
  expect(posted.imageMediaIds).toEqual([]);
  expect(await page.evaluate(() => window.__unsafe)).toBeUndefined();
});

test("editor validates and submits the same normalized Unicode text as the server", async ({ page }) => {
  await setup(page);
  let posted;
  await page.route("**/api/v1/news", route => {
    posted = route.request().postDataJSON();
    return route.fulfill({ status: 201, ...writeResponse(posted) });
  });
  await page.goto("/#news/new");
  const title = "ế".repeat(200);
  const summary = "à".repeat(500);
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill(` ${title}\u3000`);
  await page.getByLabel("Tóm tắt").fill(` ${summary}\u3000`);
  await page.getByLabel("Nội dung").fill("\u00a0Nội dung\u00a0");
  await page.getByRole("checkbox", { name: /Khách hàng/ }).check();
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(posted).toMatchObject({ title, summary, body: "\u00a0Nội dung\u00a0" });
});

test("lost create response and missing old slug never replay a POST", async ({ page }) => {
  await setup(page);
  const article = { slug: "duong-dan-cu", title: "Bài đang đối soát", summary: null, body: "Nội dung cũ",
    status: "PUBLISHED", audiences: ["STAFF"], imageMediaIds: ["42", "43"] };
  await page.addInitScript(body => {
    if (!sessionStorage.getItem("mock-original-attempt-loaded")) {
      sessionStorage.setItem("lecker_news_pending:1", JSON.stringify({ slug: body.slug, body }));
      sessionStorage.setItem("mock-original-attempt-loaded", "true");
    }
  }, article);
  let posts = 0;
  await page.route("**/api/v1/news", route => {
    posts++;
    return route.fulfill({ status: 201, json: fixture });
  });
  await page.route("**/api/v1/news/by-slug/duong-dan-cu", route => route.fulfill({ status: 404, json: {} }));
  await page.route("**/api/v1/news/images/*", route => route.fulfill({ status: 404 }));
  await page.goto("/#news/new");
  await page.reload();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(article.title);
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toBeDisabled();
  await expect(page.getByLabel("Trạng thái", { exact: true })).toHaveValue("PUBLISHED");
  await expect(page.getByText("2/20", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đăng tin", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Kiểm tra bài đã lưu" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa tìm thấy bài qua đường dẫn cũ");
  await expect(page.getByRole("button", { name: "Gửi lại lần lưu này" })).toHaveCount(0);
  const exportBackup = page.getByRole("button", { name: "Tải bản sao JSON" });
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) click.call(this);
    };
  });
  await exportBackup.click();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(article.title);
  await page.reload();
  await expect(page.getByLabel("Nội dung")).toHaveValue(article.body);

  const download = page.waitForEvent("download");
  await exportBackup.click();
  const backup = await download;
  expect(backup.suggestedFilename()).toBe("tin-tuc-can-doi-soat.json");
  expect(JSON.parse(await readFile(await backup.path(), "utf8"))).toEqual({ slug: article.slug, body: article });
  await page.reload();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(article.title);
  const startAnother = page.getByRole("button", { name: "Bỏ đối soát và soạn bài khác" });
  page.once("dialog", dialog => dialog.dismiss());
  await startAnother.click();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(article.title);
  page.once("dialog", dialog => dialog.accept());
  await startAnother.click();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toBeEditable();
  expect(posts).toBe(0);
});

test("a different article found at the same slug requires confirmation to leave recovery", async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => sessionStorage.setItem("lecker_news_pending:1",
    JSON.stringify({ slug: "ca-phe", custom: false })));
  await page.route("**/api/v1/news/by-slug/ca-phe", route => route.fulfill({ json: fixture, headers: { ETag: '"0"' } }));
  await page.goto("/#news/new");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Gửi lại lần lưu này" })).toHaveCount(0);
  await page.getByRole("button", { name: "Kiểm tra bài đã lưu" }).click();
  const open = page.getByRole("button", { name: "Mở bài tìm thấy" });
  page.once("dialog", dialog => dialog.dismiss());
  await open.click();
  await expect(page).toHaveURL(/#news\/new$/);
  expect(await page.evaluate(() => sessionStorage.getItem("lecker_news_pending:1"))).toContain("ca-phe");
  page.once("dialog", dialog => dialog.accept());
  await open.click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(await page.evaluate(() => sessionStorage.getItem("lecker_news_pending:1"))).toBeNull();
});

test("incompatible recovery data stays exportable without breaking the editor", async ({ page }) => {
  await setup(page);
  const saved = { slug: fixture.slug, body: { ...fixture, summary: 123, imageMediaIds: [] } };
  await page.addInitScript(record => sessionStorage.setItem("lecker_news_pending:1", JSON.stringify(record)), saved);
  await page.route(`**/api/v1/news/by-slug/${fixture.slug}`, route => route.fulfill({ json: fixture, headers: { ETag: '"0"' } }));
  await page.goto("/#news/new");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toBeDisabled();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải bản sao JSON" }).click();
  const backup = await download;
  expect(JSON.parse(await readFile(await backup.path(), "utf8"))).toEqual(saved);
  await page.getByRole("button", { name: "Kiểm tra bài đã lưu" }).click();
  await expect(page.getByRole("button", { name: "Mở bài tìm thấy" })).toBeVisible();
  await expect(page).toHaveURL(/#news\/new$/);
});

test("a storage failure preserves the draft before sending a creation", async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("lecker_news_pending:")) throw new DOMException("Storage is full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  let posts = 0;
  await page.route("**/api/v1/news", route => {
    posts++;
    return route.fulfill({ status: 201, json: fixture });
  });
  await page.goto("/#news/new");
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Bản chưa gửi");
  await page.getByLabel("Nội dung").fill("Nội dung đang soạn");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Trình duyệt không lưu được thông tin đối soát");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Bản chưa gửi");
  await expect(page.getByLabel("Nội dung")).toBeEditable();
  expect(posts).toBe(0);
});

for (const role of ["ADMIN", "CUSTOMER"]) test(`News checks the current ${role} session after a REST denial`, async ({ page }) => {
  await setup(page, role);
  let revoked = false;
  let checks = 0;
  await page.route("**/api/v1/auth/me", route => {
    checks++;
    return route.fulfill({ status: revoked ? 401 : 200, json: { id: 1, username: "ui-fixture", role } });
  });
  await page.route("**/api/v1/home/account", route => route.request().headers().authorization
    ? route.fulfill({ json: { id: "1", name: "Tài khoản kiểm thử", role } })
    : route.fulfill({ status: 401, json: {} }));
  await page.route("**/api/v1/news?*", route => route.fulfill({ status: 403, json: {} }));
  await page.goto("/#news");
  await expect(page.getByRole("alert")).toContainText("Bạn không có quyền");
  await expect.poll(() => checks).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBe("isolated-ui-fixture-token");
  revoked = true;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Đăng nhập để xem những tin tức dành cho bạn.")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBeNull();
});

test("an auth check for the old News token cannot clear its replacement", async ({ page }) => {
  await setup(page);
  const initialAuth = page.waitForResponse(r => r.url().endsWith("/api/v1/auth/me") && r.ok());
  await page.goto("/#news");
  await initialAuth;
  await expect(page.getByRole("link", { name: fixture.title, exact: true })).toBeVisible();
  let delayed;
  await page.route("**/api/v1/auth/me", route => {
    if (route.request().headers().authorization === "Bearer isolated-ui-fixture-token") {
      delayed = route;
      return;
    }
    return route.fulfill({ json: { id: 1, username: "ui-fixture", role: "ADMIN" } });
  });
  await page.route("**/api/v1/news?*", route => route.fulfill(route.request().headers().authorization === "Bearer replacement"
    ? { json: { content: [fixture], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 } }
    : { status: 403, json: {} }));
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect.poll(() => Boolean(delayed)).toBe(true);
  await page.evaluate(() => {
    sessionStorage.setItem("smart_cafe_token", "replacement");
    window.dispatchEvent(new CustomEvent("smart-cafe-auth-change"));
  });
  await expect(page.getByRole("link", { name: fixture.title, exact: true })).toBeVisible();
  const response = page.waitForResponse(r => r.url().endsWith("/api/v1/auth/me") && r.status() === 401);
  await delayed.fulfill({ status: 401, json: {} });
  await (await response).finished();
  await expect(page.getByRole("link", { name: fixture.title, exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("smart_cafe_token"))).toBe("replacement");
});

test("editing sends If-Match and keeps unsaved text after a conflict", async ({ page }) => {
  await setup(page);
  let ifMatch;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "PUT") {
      ifMatch = route.request().headers()["if-match"];
      return route.fulfill({ status: 412, json: {} });
    }
    return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Nội dung tôi chưa muốn mất");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Bài viết đã được thay đổi ở nơi khác");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Nội dung tôi chưa muốn mất");
  expect(ifMatch).toBe('"0"');
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
});

test("a failed conflict reload keeps the draft visible and a successful retry replaces it", async ({ page }) => {
  await setup(page);
  let phase = "original";
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "PUT") return route.fulfill({ status: 412, json: {} });
    if (phase === "unavailable") return route.fulfill({ status: 503, json: {} });
    const latest = phase === "latest";
    return route.fulfill({ json: { ...fixture, title: latest ? "Bài đã cập nhật" : fixture.title, version: latest ? 1 : 0 },
      headers: { ETag: latest ? '"1"' : '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  const title = page.getByRole("textbox", { name: /^Tiêu đề/ });
  await title.fill("Bản nháp cần giữ");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Bài viết đã được thay đổi ở nơi khác");
  phase = "unavailable";
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Tải bản mới" }).click();
  await expect(page.getByRole("alert")).toContainText("Dịch vụ chưa sẵn sàng");
  await expect(title).toHaveValue("Bản nháp cần giữ");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
  phase = "latest";
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Tải bản mới" }).click();
  await expect(title).toHaveValue("Bài đã cập nhật");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
});

test("a lost PUT response allows checking the newer version while preserving the edit", async ({ page }) => {
  await setup(page);
  let writes = 0;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "PUT") {
      writes++;
      return route.abort("connectionreset");
    }
    return route.fulfill({ json: { ...fixture, version: writes }, headers: { ETag: `"${writes}"` } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Bản cập nhật đang soạn");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu bài");
  await page.getByRole("button", { name: "Kiểm tra phiên bản máy chủ" }).click();
  await expect(page.getByRole("alert")).toContainText("Phiên bản trên máy chủ đã thay đổi");
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Bản cập nhật đang soạn");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
  expect(writes).toBe(1);
});

test("a lost PUT can be verified by version and content while keeping later edits", async ({ page }) => {
  await setup(page);
  let committed, writes = 0;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "PUT") {
      writes++;
      committed = writeResponse(route.request().postDataJSON(), 1);
      return route.abort("connectionreset");
    }
    return route.fulfill(committed ?? { json: fixture, headers: { ETag: '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  const title = page.getByRole("textbox", { name: /^Tiêu đề/ });
  await title.fill("Bản đã lưu trên máy chủ");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu bài");
  await title.fill("Bản đang soạn thêm");
  await page.getByRole("button", { name: "Kiểm tra phiên bản máy chủ" }).click();
  await expect(page.getByText("Đã đối chiếu và xác nhận lần lưu trước. Các chỉnh sửa sau đó đang chờ lưu.")).toBeVisible();
  await expect(title).toHaveValue("Bản đang soạn thêm");
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
  expect(writes).toBe(1);
});

test("a failed recovery reload owns the editor and retains both drafts", async ({ page }) => {
  await setup(page);
  const reloadStarted = Promise.withResolvers();
  const releaseReload = Promise.withResolvers();
  let reads = 0, writes = 0;
  await page.route(`**/api/v1/news/${fixture.id}`, async route => {
    if (route.request().method() === "PUT") {
      writes++;
      return route.abort("connectionreset");
    }
    if (writes && ++reads === 1) {
      reloadStarted.resolve();
      await releaseReload.promise;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  const title = page.getByRole("textbox", { name: /^Tiêu đề/ });
  await title.fill("Nội dung đã gửi");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu bài");
  await title.fill("Bản nháp mới hơn");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Tải bản mới", exact: true }).click();
  await reloadStarted.promise;
  try {
    await expect(page.getByRole("button", { name: "Kiểm tra phiên bản máy chủ" })).toBeDisabled();
    await expect(title).toHaveValue("Bản nháp mới hơn");
  } finally {
    releaseReload.resolve();
  }
  await expect(page.getByRole("alert")).toContainText("Dịch vụ chưa sẵn sàng");
  await expect(page.getByRole("button", { name: "Thử lại", exact: true })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải bản sao JSON", exact: true }).click();
  const backup = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(backup).toMatchObject({
    formatVersion: 1, operation: "UPDATE", postId: fixture.id, baseEtag: '"0"',
    expected: { body: { title: "Nội dung đã gửi" }, slug: fixture.slug, version: 1, snapshot: { title: "Nội dung đã gửi" } },
    currentDraft: { title: "Bản nháp mới hơn" },
  });
  expect(JSON.stringify(backup)).not.toContain("isolated-ui-fixture-token");
  expect(reads).toBe(1);
  expect(writes).toBe(1);
});

test("a 201 with mismatched content retains recovery until the saved article matches", async ({ page }) => {
  await setup(page);
  let committed, writes = 0;
  await page.route("**/api/v1/news", route => {
    writes++;
    committed = writeResponse(route.request().postDataJSON());
    return route.fulfill({ ...committed, status: 201, json: { ...committed.json, title: "Bài khác" } });
  });
  await page.route("**/api/v1/news/by-slug/*", route => route.fulfill(committed));
  await page.goto("/#news/new");
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Bài cần đối soát");
  await page.getByLabel("Nội dung").fill("Nội dung bài cần đối soát");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu bài");
  await expect(page).toHaveURL(/#news\/new$/);
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Bài cần đối soát");
  await page.getByRole("button", { name: "Kiểm tra bài đã lưu" }).click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(writes).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem("lecker_news_pending:1"))).toBeNull();
});

for (const response of ["connection reset", "unexpected success status"]) test(`DELETE with ${response} requires reading the article before another archive`, async ({ page }) => {
  await setup(page);
  let writes = 0;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "DELETE") {
      writes++;
      return response === "connection reset" ? route.abort("connectionreset") : route.fulfill({ status: 202, json: {} });
    }
    return route.fulfill({ json: { ...fixture, status: writes ? "ARCHIVED" : "PUBLISHED", version: writes },
      headers: { ETag: `"${writes}"` } });
  });
  await page.goto(`/#news/${fixture.id}`);
  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận lưu trữ" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu trữ");
  await expect(page.getByRole("button", { name: "Lưu trữ tin", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Tải bản mới" }).click();
  await expect(page.getByText("Đã lưu trữ", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lưu trữ tin", exact: true })).toHaveCount(0);
  expect(writes).toBe(1);
});

test("dirty editor protects cancel and browser back navigation", async ({ page }) => {
  await setup(page);
  await page.goto("/#news");
  await page.getByRole("link", { name: "Viết tin mới" }).click();
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Bản đang viết");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("link", { name: "Hủy và quay lại" }).click();
  await expect(page).toHaveURL(/#news\/new$/);
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Bản đang viết");
  page.once("dialog", dialog => dialog.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(/#news\/new$/);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("link", { name: "Hủy và quay lại" }).click();
  await expect(page.getByRole("heading", { name: "Quản lý tin tức", exact: true })).toBeVisible();
});

test("editor scroll keeps a dirty or saving news draft and preserves the portal navigation guard", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: page.viewportSize().width, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let releaseSave;
  const pendingSave = new Promise(resolve => { releaseSave = resolve; });
  await page.route("**/api/v1/news", async route => {
    await pendingSave;
    await route.fulfill({ status: 201, json: fixture, headers: { ETag: '"0"' } });
  });
  const prompts = [];
  page.on("dialog", async dialog => { prompts.push(dialog.message()); await dialog.dismiss(); });
  await page.goto("/#news/new");
  const title = page.getByRole("textbox", { name: /^Tiêu đề/ });
  const content = page.getByLabel("Nội dung");
  await title.fill("Bản đang viết");
  await content.fill("Nội dung cần giữ");
  const top = page.getByRole("button", { name: "Về đầu trang", exact: true });

  for (const activate of [() => top.click(), () => top.press("Enter"), () => top.press("Space")]) {
    await top.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await activate();
    expect(prompts).toEqual([]);
    await expect(page).toHaveURL(/#news\/new$/);
    await expect(title).toHaveValue("Bản đang viết");
    await expect(content).toHaveValue("Nội dung cần giữ");
    await expect(page.getByRole("main")).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(2);
  }

  const drawer = page.getByRole("button", { name: "Mở menu quản trị" });
  if (await drawer.isVisible()) await drawer.click();
  await page.getByRole("navigation", { name: "Chức năng quản trị" }).getByRole("link", { name: "Tổng quan", exact: true }).click();
  expect(prompts).toEqual([expect.stringContaining("thay đổi chưa lưu")]);
  await expect(page).toHaveURL(/#news\/new$/);
  await expect(content).toHaveValue("Nội dung cần giữ");

  try {
    await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
    await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
    await expect(page.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
    await top.click();
    expect(prompts).toHaveLength(1);
    await expect(page).toHaveURL(/#news\/new$/);
    await expect(page.getByRole("main")).toBeFocused();
    await expect(content).toHaveValue("Nội dung cần giữ");
  } finally {
    releaseSave();
  }
});

for (const [name, destination] of [["Thực đơn", /#admin-menu$/], ["Tin tức", /#news$/]]) {
  test(`portal navigation to ${name} asks before leaving an unsaved news draft`, async ({ page }) => {
    await setup(page);
    await page.route("**/api/v1/menu/{items,categories}?*", route => route.fulfill({
      json: { content: [], totalElements: 0, page: 0, size: Number(new URL(route.request().url()).searchParams.get("size")) },
    }));
    await page.goto("/#news");
    const sidebar = page.getByRole("navigation", { name: "Chức năng quản trị" });
    const drawer = page.getByRole("button", { name: "Mở menu quản trị" });
    await expect(page).toHaveURL(/#news$/);
    const newsHeading = page.getByRole("heading", { name: "Quản lý tin tức", exact: true });
    await expect(newsHeading).toBeVisible();

    await page.getByRole("link", { name: "Viết tin mới" }).click();
    await expect(page).toHaveURL(/#news\/new$/);
    const title = page.getByRole("textbox", { name: /^Tiêu đề/ });
    const content = page.getByLabel("Nội dung");
    await title.fill("Bản đang viết");
    await content.fill("Nội dung chưa lưu");

    const prompts = [];
    let discard = false;
    page.on("dialog", async dialog => {
      prompts.push({ type: dialog.type(), message: dialog.message() });
      if (discard) await dialog.accept();
      else await dialog.dismiss();
    });
    const link = sidebar.getByRole("link", { name, exact: true });
    const useLink = async () => {
      if (await drawer.isVisible() && await drawer.getAttribute("aria-expanded") === "false") await drawer.click();
      await link.click();
    };
    const warning = { type: "confirm", message: expect.stringContaining("thay đổi chưa lưu") };
    await useLink();
    expect(prompts).toEqual([warning]);
    await expect(page).toHaveURL(/#news\/new$/);
    await expect(title).toHaveValue("Bản đang viết");
    await expect(content).toHaveValue("Nội dung chưa lưu");

    discard = true;
    await useLink();
    await expect(page).toHaveURL(destination);
    await expect(title).toHaveCount(0);
    if (name === "Tin tức") await expect(newsHeading).toBeVisible();
    else {
      await expect(page.getByRole("heading", { name: "Quản lý thực đơn" })).toBeVisible();
      await expect(page.getByRole("cell", { name: "Không tìm thấy món nào." })).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
    expect(prompts).toEqual([warning, warning]);
  });
}

test("archive confirmation traps focus, restores it and sends the current version", async ({ page }) => {
  await setup(page);
  let archived = false;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "DELETE") {
      archived = route.request().headers()["if-match"] === '"0"';
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}`);
  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Giữ lại" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Xác nhận lưu trữ" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Giữ lại" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Lưu trữ tin", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  await dialog.getByRole("button", { name: "Xác nhận lưu trữ" }).click();
  await expect(page).toHaveURL(/#news$/);
  expect(archived).toBe(true);
});

test("stale archive requires loading the latest version before retrying", async ({ page }) => {
  await setup(page);
  const versions = [];
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "DELETE") {
      versions.push(route.request().headers()["if-match"]);
      return route.fulfill({ status: versions.length === 1 ? 412 : 204 });
    }
    return route.fulfill({ json: { ...fixture, version: versions.length }, headers: { ETag: `"${versions.length}"` } });
  });
  await page.goto(`/#news/${fixture.id}`);
  const archive = page.getByRole("button", { name: "Lưu trữ tin", exact: true });
  const confirm = page.getByRole("button", { name: "Xác nhận lưu trữ" });
  await archive.click();
  await confirm.click();
  await expect(page.getByRole("alert")).toContainText("Phiên bản bài viết đã thay đổi");
  await expect(archive).toBeDisabled();
  await page.getByRole("button", { name: "Tải bản mới" }).click();
  await archive.click();
  await confirm.click();
  await expect(page).toHaveURL(/#news$/);
  expect(versions).toEqual(['"0"', '"1"']);
});

test("the editor deletes the saved article after confirmation without saving unsaved edits", async ({ page }) => {
  await setup(page);
  const writes = [];
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), etag: request.headers()["if-match"], body: request.postData() });
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  await page.locator("#news-title-input").fill("Tiêu đề đang sửa");
  const remove = page.getByRole("button", { name: "Xóa bài viết", exact: true });
  const dialog = page.getByRole("dialog", { name: "Xóa bài viết?" });
  await remove.click();
  await expect(dialog).toContainText(fixture.title);
  await expect(dialog).toContainText("Những chỉnh sửa chưa lưu sẽ bị bỏ.");
  await expect(dialog).not.toContainText("lưu trữ");
  await dialog.getByRole("button", { name: "Giữ lại" }).click();
  await expect(remove).toBeFocused();
  await expect(page.locator("#news-title-input")).toHaveValue("Tiêu đề đang sửa");
  expect(writes).toEqual([]);

  await remove.click();
  await dialog.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page).toHaveURL(/#news$/);
  expect(writes).toEqual([{ method: "DELETE", etag: '"0"', body: null }]);
});

test("an unconfirmed editor delete is checked against the server before another attempt", async ({ page }) => {
  await setup(page);
  let deletions = 0;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "DELETE") {
      deletions++;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: deletions ? { ...fixture, status: "ARCHIVED", version: 1 } : fixture,
      headers: { ETag: `"${deletions}"` } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  const remove = page.getByRole("button", { name: "Xóa bài viết", exact: true });
  await remove.click();
  await page.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả xóa");
  await expect(remove).toBeDisabled();
  await page.getByRole("button", { name: "Tải bản mới" }).click();
  await expect(page.locator("#news-publish-status")).toHaveValue("ARCHIVED");
  await expect(remove).toHaveCount(0);
  expect(deletions).toBe(1);
});

test("admin read without an ETag offers a retry before opening the editor", async ({ page }) => {
  await setup(page);
  let tag;
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.fulfill({
    json: fixture, headers: tag ? { ETag: tag } : {},
  }));
  await page.goto(`/#news/${fixture.id}/edit`);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
  tag = '"0"';
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(fixture.title);
});

test("private images use bearer, uploading preserves images and invalid files are rejected", async ({ page }) => {
  await setup(page);
  let auth, posted;
  const pixel = newsPixel;
  await page.route("**/api/v1/news/images", route => route.fulfill({ status: 201, json: { mediaId: "42", url: "/api/v1/news/images/42" } }));
  await page.route("**/api/v1/news/images/42", route => { auth = route.request().headers().authorization; return route.fulfill({ contentType: "image/png", body: pixel }); });
  await page.route("**/api/v1/news", route => { posted = route.request().postDataJSON(); return route.fulfill({ status: 201, ...writeResponse(posted) }); });
  await page.goto("/#news/new");
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Tin có ảnh");
  await page.getByLabel("Nội dung", { exact: false }).fill("Nội dung tin có ảnh");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await page.locator('input[type="file"]').setInputFiles({ name: "bad.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(page.getByRole("alert")).toContainText("Chọn ảnh PNG/JPEG");
  await page.locator('input[type="file"]').setInputFiles({ name: "image.png", mimeType: "image/png", buffer: pixel });
  await expect(page.getByRole("button", { name: "Gỡ ảnh 1" })).toBeVisible();
  await expect.poll(() => auth).toBe("Bearer isolated-ui-fixture-token");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(posted.imageMediaIds).toEqual(["42"]);
});

for (const status of [204, 503]) test(`leaving during archive ignores the late ${status} response`, async ({ page }) => {
  await setup(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let release, started, settled;
  const responseGate = new Promise(resolve => { release = resolve; });
  const requestStarted = new Promise(resolve => { started = resolve; });
  const requestSettled = new Promise(resolve => { settled = resolve; });
  const archivedPath = `/api/v1/news/${fixture.id}`;
  for (const event of ["requestfinished", "requestfailed"]) page.on(event, request => {
    if (request.method() === "DELETE" && new URL(request.url()).pathname === archivedPath) settled();
  });
  await page.route(`**${archivedPath}`, async route => {
    if (route.request().method() !== "DELETE") return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
    started(); await responseGate;
    try { await route.fulfill(status === 204 ? { status } : { status, json: {} }); }
    catch { /* Navigation may already have cancelled this request. */ }
  });
  await page.goto("/#admin");
  await expect(page.getByRole("heading", { name: "Bảng Điều Khiển Quản Lý" })).toBeVisible();
  await page.evaluate(() => { location.hash = "#news"; });
  await page.getByRole("heading", { name: fixture.title, exact: true }).getByRole("link").click();
  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận lưu trữ", exact: true }).click();
  await requestStarted;
  await page.goBack(); await expect(page).toHaveURL(/#news$/);
  await page.goBack(); await expect(page).toHaveURL(/#admin$/);
  release(); await requestSettled;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await expect(page).toHaveURL(/#admin$/);
  expect(errors).toEqual([]);
});

test("customer cannot access editor and article text never becomes HTML", async ({ page }) => {
  await setup(page, "CUSTOMER");
  await page.goto("/#news");
  await expect(page.getByRole("heading", { name: "Chuyện từ LECKER" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Viết tin mới" })).toHaveCount(0);
  await expect(page.getByLabel("Trạng thái", { exact: true })).toHaveCount(0);
  await page.goto("/#news/new");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền quản lý tin tức" })).toBeVisible();
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.fulfill({ json: { ...fixture, title: "<img src=x onerror=alert(1)>", body: "<script>window.__unsafe=true</script>" } }));
  await page.goto(`/#news/${fixture.id}`);
  await expect(page.getByRole("heading", { name: "<img src=x onerror=alert(1)>" })).toBeVisible();
  await expect(page.getByText("<script>window.__unsafe=true</script>", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__unsafe)).toBeUndefined();
});

test("staff socket refreshes the feed and reconnects without putting tokens in URLs", async ({ page }) => {
  await setup(page, "STAFF");
  let socket, title = fixture.title;
  await page.routeWebSocket("**/api/v1/news/events", ws => { socket = ws; ws.onMessage(() => ws.send('{"type":"READY"}')); });
  await page.route("**/api/v1/news?*", route => route.fulfill({ json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 } }));
  await page.goto("/#news");
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  title = "Tin vừa được cập nhật"; socket.send('{"type":"NEWS_CHANGED"}');
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  expect(socket.url()).not.toContain("token");
  socket.close({ code: 1011, reason: "Test disconnect" });
  await expect(page.getByRole("status").filter({ hasText: "Đang đồng bộ" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
});

test("staff reconnects when the socket opens but never confirms it is ready", async ({ page }) => {
  await page.clock.install();
  await setup(page, "STAFF");
  let connections = 0;
  let bearerFrames = 0;
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    const attempt = ++connections;
    socket.onMessage(() => {
      bearerFrames++;
      if (attempt > 1) socket.send('{"type":"READY"}');
    });
  });
  await page.goto("/#news");
  await expect.poll(() => bearerFrames).toBe(1);
  await page.clock.runFor(17000);
  await expect.poll(() => connections).toBe(2);
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  await page.clock.runFor(17000);
  expect(connections).toBe(2);
});

test("staff retries when socket construction and its first send fail", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.newsSocketAttempts = 0;
    window.WebSocket = class extends NativeSocket {
      constructor(url, protocols) {
        if (!url.endsWith("/api/v1/news/events")) { super(url, protocols); return; }
        const attempt = ++window.newsSocketAttempts;
        if (attempt === 1) throw new DOMException("Could not open socket", "InvalidStateError");
        super(url, protocols);
        if (attempt === 2) this.send = () => {
          window.newsSocketSendFailed = true;
          throw new DOMException("Could not send", "InvalidStateError");
        };
      }
    };
  });
  const uncaught = [];
  page.on("pageerror", error => uncaught.push(error.message));
  await page.goto("/#news");
  const attempts = () => page.evaluate(() => window.newsSocketAttempts);
  await expect.poll(attempts).toBe(1);
  await page.clock.fastForward(1100);
  await expect.poll(attempts).toBe(2);
  await expect.poll(() => page.evaluate(() => window.newsSocketSendFailed)).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: "Đang đồng bộ" })).toBeVisible();
  await page.clock.fastForward(2100);
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  expect(await attempts()).toBe(3);
  expect(uncaught).toEqual([]);
});

test("guest gate, empty feed, retry and mobile layout remain usable", async ({ page }) => {
  await setup(page, "CUSTOMER", { empty: true });
  await page.goto("/#news");
  await expect(page.getByRole("heading", { name: "Chưa có câu chuyện nào" })).toBeVisible();
  await expect.poll(() => page.locator(".news-banner img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "Xem thực đơn" })).toHaveAttribute("href", "#customer");
  await page.route("**/api/v1/news?*", route => route.fulfill({ status: 503, json: {} }));
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  await page.route("**/api/v1/news?*", route => route.fulfill({ json: { content: [fixture], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 } }));
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.route("**/api/v1/home/account", route => route.fulfill({ status: 403, json: {} }));
  await page.reload();
  await expect(page.getByText("Đăng nhập để xem những tin tức dành cho bạn.")).toBeVisible();
});

for (const [path, broken, message] of [
  ["", { content: [{ ...fixture, audiences: null }], totalElements: 1, totalPages: 1, last: true }, "Chưa tải được tin tức"],
  [`/${fixture.id}`, { ...fixture, images: null }, "Chưa mở được bài viết"],
  [`/${fixture.id}/edit`, { ...fixture, summary: 123 }, "Chưa kết nối được máy chủ"],
]) test(`malformed news data at ${path || "feed"} can be retried`, async ({ page }) => {
  await setup(page);
  const apiPath = path.replace(/\/edit$/, "");
  let payload = broken;
  await page.route(apiPath ? `**/api/v1/news${apiPath}` : "**/api/v1/news?*", route => route.fulfill({
    json: payload,
    headers: { ETag: '"0"' },
  }));
  await page.goto(`/#news${path}`);
  await expect(page.getByRole("alert")).toContainText(message);
  payload = apiPath ? fixture : { content: [fixture], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 };
  await page.getByRole("button", { name: "Thử lại" }).click();
  if (path.endsWith("/edit")) await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(fixture.title);
  else await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
});

test("policy-close reconnects only after the server confirms the STAFF identity again", async ({ page }) => {
  await setup(page, "STAFF");
  let accountChecks = 0, connections = 0, socket;
  await page.route("**/api/v1/home/account", route => {
    accountChecks++;
    return route.fulfill({ json: { id: "1", name: "Staff fixture", role: "STAFF" } });
  });
  await page.routeWebSocket("**/api/v1/news/events", ws => {
    connections++; socket = ws; ws.onMessage(() => ws.send('{"type":"READY"}'));
  });
  await page.goto("/#news");
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  socket.close({ code: 1008, reason: "Revalidate current identity" });
  await expect.poll(() => accountChecks).toBeGreaterThan(1);
  await expect.poll(() => connections).toBe(2);
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
});

test("policy-close stops reconnecting when the current session is revoked", async ({ page }) => {
  await page.clock.install();
  await setup(page, "STAFF");
  let revoked = false, connections = 0, socket;
  await page.route("**/api/v1/home/account", route => route.fulfill(revoked
    ? { status: 403, json: {} } : { json: { id: "1", name: "Staff fixture", role: "STAFF" } }));
  await page.routeWebSocket("**/api/v1/news/events", ws => {
    connections++; socket = ws; ws.onMessage(() => ws.send('{"type":"READY"}'));
  });
  await page.goto("/#news");
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  revoked = true; socket.close({ code: 1008, reason: "Session revoked" });
  await expect(page.getByText("Đăng nhập để xem những tin tức dành cho bạn.")).toBeVisible();
  await page.clock.fastForward(35000);
  expect(connections).toBe(1);
});

test("repeated policy-close uses backoff across successful identity rechecks", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-12T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-12T00:01:00Z"));
  await setup(page, "STAFF");
  let accountChecks = 0, identityRevision = 0;
  const sockets = [];
  await page.route("**/api/v1/home/account", route => {
    accountChecks++;
    return route.fulfill({ json: { id: "1", name: `Staff fixture ${identityRevision}`, role: "STAFF" } });
  });
  await page.routeWebSocket("**/api/v1/news/events", ws => { sockets.push(ws); ws.onMessage(() => {}); });
  await page.goto("/#news");
  await expect(page.getByRole("button", { name: "Tài khoản Staff fixture 0", exact: true })).toBeVisible();
  await page.clock.runFor(10);
  await expect.poll(() => sockets.length).toBe(1);
  for (let attempt = 0; attempt < 3; attempt++) {
    identityRevision = attempt + 1;
    const previousChecks = accountChecks;
    sockets[attempt].close({ code: 1008, reason: "Policy close before READY" });
    await expect.poll(() => accountChecks).toBeGreaterThan(previousChecks);
    await expect(page.getByRole("button", { name: `Tài khoản Staff fixture ${identityRevision}`, exact: true })).toBeVisible();
    const delay = 1000 * 2 ** attempt;
    await page.clock.fastForward(delay - 100);
    expect(sockets.length).toBe(attempt + 1);
    await page.clock.fastForward(100);
    await expect.poll(() => sockets.length).toBe(attempt + 2);
  }
});

test("changing the system clock does not change reconnect backoff", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-12T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-12T00:01:00Z"));
  await setup(page, "STAFF");
  let identityRevision = 0;
  const sockets = [];
  await page.route("**/api/v1/home/account", route => route.fulfill({
    json: { id: "1", name: "Staff fixture " + identityRevision, role: "STAFF" },
  }));
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    sockets.push(socket);
    socket.onMessage(() => {});
  });
  await page.goto("/#news");
  await expect(page.getByRole("button", { name: /^Tài khoản / })).toBeVisible();
  await page.clock.runFor(10);
  await expect.poll(() => sockets.length).toBe(1);

  for (const [index, wallTime] of ["2026-11-11T23:00:00Z", "2026-11-12T02:00:00Z"].entries()) {
    identityRevision++;
    sockets[index].close({ code: 1008 });
    await expect(page.getByRole("button", { name: "Tài khoản Staff fixture " + identityRevision })).toBeVisible();
    await page.clock.setSystemTime(new Date(wallTime));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const backoff = 1000 * 2 ** index;
    await page.clock.runFor(backoff - 1);
    expect(sockets).toHaveLength(index + 1);
    await page.clock.runFor(1);
    await expect.poll(() => sockets.length).toBe(index + 2);
  }
});

for (const [code, message] of [["NEWS_WRITE_BUSY", "Dữ liệu đang có xung đột."],
  ["NEWS_SLUG_TAKEN", "Đường dẫn bài viết đã được sử dụng."]])
test(`conflict feedback identifies ${code} and preserves the draft`, async ({ page }) => {
  await setup(page);
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.request().method() === "PUT"
    ? route.fulfill({ status: 409, json: { status: 409, code } })
    : route.fulfill({ json: fixture, headers: { ETag: '"0"' } }));
  await page.goto(`/#news/${fixture.id}/edit`);
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Nội dung chưa muốn mất");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(message);
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue("Nội dung chưa muốn mất");
  if (code !== "NEWS_SLUG_TAKEN") await expect(page.getByRole("alert")).not.toContainText("Đường dẫn");
});

test("admin filters and pagination retain query boundaries", async ({ page }) => {
  await setup(page);
  const queries = [];
  await page.route("**/api/v1/news?*", route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(Object.fromEntries(query));
    const index = Number(query.get("page"));
    const status = query.get("status") ?? "PUBLISHED";
    const content = (index ? [fixture] : firstPage).map(post => ({ ...post, status }));
    return route.fulfill({ json: { content, totalElements: 7, totalPages: 2, page: index, size: 6, last: index === 1 } });
  });
  await page.goto("/#news");
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("ARCHIVED");
  await expect.poll(() => queries.at(-1)?.status).toBe("ARCHIVED");
  await page.getByRole("button", { name: "Trang sau →" }).click();
  await expect.poll(() => queries.at(-1)?.page).toBe("1");
  await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
  await page.getByLabel("Sắp xếp", { exact: true }).selectOption("updatedAt,desc");
  await expect.poll(() => queries.at(-1)).toEqual({ page: "0", size: "6", sort: "updatedAt,desc", status: "ARCHIVED" });
});

test("an empty in-range page offers retry and an out-of-range page returns to the last available page", async ({ page }) => {
  await setup(page);
  let contracted = false;
  const pages = [];
  await page.route("**/api/v1/news?*", route => {
    const index = Number(new URL(route.request().url()).searchParams.get("page"));
    pages.push(index);
    return route.fulfill({ json: {
      content: index ? [] : contracted ? [fixture] : firstPage, totalElements: contracted ? 1 : 7,
      totalPages: contracted ? 1 : 2, last: contracted || index === 1, page: index, size: 6,
    } });
  });
  await page.goto("/#news");
  await page.getByRole("button", { name: "Trang sau →" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  contracted = true;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  expect(pages.slice(-3)).toEqual([1, 1, 0]);
});

test("list rejects a response for a different page and retries the selected page", async ({ page }) => {
  await setup(page);
  let wrongPage = true;
  await page.route("**/api/v1/news?*", route => {
    const index = Number(new URL(route.request().url()).searchParams.get("page"));
    return route.fulfill({ json: {
      content: index ? [{ ...fixture, title: "Bài ở trang sau" }] : firstPage,
      totalElements: 7, totalPages: 2, last: !!index, size: 6, page: wrongPage ? 0 : index,
    } });
  });
  await page.goto("/#news");
  await page.getByRole("button", { name: "Trang sau →" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  await expect(page.getByRole("heading", { name: fixture.title })).toHaveCount(0);
  wrongPage = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: "Bài ở trang sau" })).toBeVisible();
  await expect(page.getByText("Trang 2 / 2")).toBeVisible();
});

test("partial pages cannot replace the list and returning to page one keeps filters", async ({ page }) => {
  await setup(page);
  const queries = [];
  await page.route("**/api/v1/news?*", route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(Object.fromEntries(query));
    const index = Number(query.get("page"));
    return route.fulfill({ json: { content: index ? [fixture] : firstPage, totalElements: 8, totalPages: 2,
      page: index, size: 6, last: index === 1 } });
  });
  await page.goto("/#news");
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("PUBLISHED");
  await page.getByRole("button", { name: "Trang sau →" }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  await page.getByRole("button", { name: "Về trang đầu" }).click();
  await expect(page.getByText("Trang 1 / 2")).toBeVisible();
  expect(queries.at(-1)).toMatchObject({ page: "0", status: "PUBLISHED" });
});

test("admin list rejects a response from a different status filter", async ({ page }) => {
  await setup(page);
  let archived = false;
  await page.route("**/api/v1/news?*", route => route.fulfill({ json: {
    content: [{ ...fixture, status: archived ? "ARCHIVED" : "PUBLISHED" }],
    totalElements: 1, totalPages: 1, page: 0, size: 6, last: true,
  } }));
  await page.goto("/#news");
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("ARCHIVED");
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  await expect(page.getByRole("heading", { name: fixture.title })).toHaveCount(0);
  archived = true;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  await expect(page.getByLabel("Trạng thái", { exact: true })).toHaveValue("ARCHIVED");
});

test("a reader response for another audience is rejected and retries use the local fallback cover", async ({ page }) => {
  await setup(page, "CUSTOMER");
  let audiences = ["STAFF"];
  const article = () => ({ ...fixture, audiences, thumbnailUrl: null });
  await page.route("**/api/v1/news?*", route => route.fulfill({ json: {
    content: [article()], totalElements: 1, totalPages: 1, page: 0, size: 6, last: true,
  } }));
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.fulfill({ json: article() }));
  await page.goto("/#news");
  await expect(page.getByRole("alert")).toContainText("Chưa tải được tin tức");
  await expect(page.getByRole("heading", { name: fixture.title })).toHaveCount(0);
  await page.goto(`/#news/${fixture.id}`);
  await expect(page.getByRole("alert")).toContainText("Chưa mở được bài viết");
  await expect(page.getByText(fixture.body, { exact: true })).toHaveCount(0);
  audiences = ["CUSTOMER"];
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  await page.goto("/#news");
  const cover = page.locator(".news-card-cover img");
  await expect(cover).toHaveAttribute("src", /^\/images\//);
  await expect(cover).toHaveAttribute("alt", "");
});

test("an active tab cannot infer a broken transport from a quiet ready socket", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  let connection, sockets = 0, reads = 0, title = fixture.title;
  await page.route("**/api/v1/news?*", route => {
    reads++;
    return route.fulfill({ json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, page: 0, size: 6, last: true } });
  });
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    connection = socket;
    sockets++;
    socket.onMessage(() => socket.send('{"type":"READY"}'));
  });
  await page.goto("/#news");
  const ready = page.getByRole("status").filter({ hasText: "Tự động cập nhật" });
  await expect(ready).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const before = reads;
  title = "Tin mới mà WebSocket chưa thông báo";
  await page.clock.fastForward(10 * 60 * 1000);
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  await expect(ready).toBeVisible();
  expect(reads).toBe(before);
  expect(sockets).toBe(1);

  connection.send('{"type":"NEWS_CHANGED"}');
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  expect(reads).toBe(before + 1);
  expect(sockets).toBe(1);
});

test("returning to a visible tab replaces a silent socket and refreshes news once", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  let sockets = 0, title = fixture.title;
  await page.addInitScript(() => {
    Object.defineProperty(document, "visibilityState", { get: () => window.newsVisibility ?? "visible" });
  });
  await page.route("**/api/v1/news?*", route => route.fulfill({
    json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, page: 0, size: 6, last: true },
  }));
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    sockets++;
    socket.onMessage(() => socket.send('{"type":"READY"}'));
  });
  await page.goto("/#news");
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(50);
  expect(sockets).toBe(1);

  title = "Tin mới trong lúc rời tab";
  await page.clock.fastForward(61000);
  await page.evaluate(() => {
    window.newsVisibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await page.clock.runFor(50);
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  expect(sockets).toBe(1);

  await page.evaluate(() => {
    window.newsVisibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(50);
  expect(sockets).toBe(2);
});

test("an offline event retires a ready socket and reconnects once online", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  let sockets = 0, online = true;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "onLine", { get: () => window.auditOnline ?? true });
  });
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    sockets++;
    socket.onMessage(() => socket.send('{"type":"READY"}'));
  });
  await page.goto("/#news");
  const ready = page.getByRole("status").filter({ hasText: "Tự động cập nhật" });
  await expect(ready).toBeVisible();
  await page.clock.fastForward(60000);
  await expect(ready).toBeVisible();
  expect(sockets).toBe(1);
  online = false;
  await page.evaluate(value => {
    window.auditOnline = value;
    window.dispatchEvent(new Event("offline"));
  }, online);
  await expect(ready).toHaveCount(0);
  await page.clock.fastForward(60000);
  expect(sockets).toBe(1);
  online = true;
  await page.evaluate(value => {
    window.auditOnline = value;
    window.dispatchEvent(new Event("online"));
  }, online);
  await expect(ready).toBeVisible();
  expect(sockets).toBe(2);
});

for (const failure of ["connection reset", "HTTP 503"]) test(`upload ${failure} locks further uploads in the editor`, async ({ page }) => {
  await setup(page);
  let uploads = 0;
  await page.route("**/api/v1/news/images", route => {
    uploads++;
    return failure === "connection reset" ? route.abort("connectionreset") : route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/#news/new");
  await page.locator('input[type="file"]').setInputFiles({ name: "test.png", mimeType: "image/png", buffer: newsPixel });
  await expect(page.getByRole("alert")).toContainText("Chưa rõ kết quả tải ảnh.");
  await expect(page.getByRole("button", { name: "Gỡ ảnh 1" })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toBeDisabled();
  await expect(page.getByRole("button", { name: "Lưu bản nháp", exact: true })).toBeEnabled();
  expect(uploads).toBe(1);
});

const invalidUploads = {
  "incomplete data": {},
  "out-of-range ID": { mediaId: "9223372036854775808", url: "/api/v1/news/images/9223372036854775808" },
  "duplicate ID": { mediaId: "42", url: "/api/v1/news/images/42" },
};
for (const [reason, invalidResponse] of Object.entries(invalidUploads)) test(`upload with ${reason} keeps verified images`, async ({ page }) => {
  await setup(page);
  let uploaded = 0;
  let submitted;
  await page.route("**/api/v1/news/images", route => route.fulfill({
    status: 201, json: ++uploaded === 1 ? { mediaId: "42", url: "/api/v1/news/images/42" } : invalidResponse,
  }));
  await page.route("**/api/v1/news/images/42", route => route.fulfill({ status: 404 }));
  await page.route("**/api/v1/news", route => {
    submitted = route.request().postDataJSON();
    return route.fulfill({ status: 201, ...writeResponse(submitted) });
  });
  await page.goto("/#news/new");
  const input = page.locator('input[type="file"]');
  await input.setInputFiles(["confirmed", "incomplete"].map(name => ({
    name: `${name}.png`, mimeType: "image/png", buffer: newsPixel,
  })));
  await expect(page.getByRole("alert")).toContainText("Chưa rõ kết quả tải ảnh.");
  await expect(input).toBeDisabled();
  await expect(page.getByText("1/20", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Bài có ảnh");
  await page.getByLabel("Nội dung").fill("Nội dung");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}$`));
  expect(submitted.imageMediaIds).toEqual(["42"]);
});

test("restoring archived news publishes the chosen status with the loaded ETag", async ({ page }) => {
  await setup(page);
  let saved;
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "PUT") {
      saved = { body: route.request().postDataJSON(), etag: route.request().headers()["if-match"] };
      return route.fulfill({ json: { ...fixture, ...saved.body, version: 3 }, headers: { ETag: '"3"' } });
    }
    return route.fulfill({ json: saved ? { ...fixture, ...saved.body, version: 3 } : { ...fixture, status: "ARCHIVED", version: 2 }, headers: { ETag: saved ? '"3"' : '"2"' } });
  });
  await page.goto(`/#news/${fixture.id}/edit`);
  await expect(page.getByRole("heading", { name: "Chỉnh sửa tin tức", exact: true })).toBeVisible();
  await expect(page.locator("#news-publish-status")).toHaveValue("ARCHIVED");
  await page.locator("#news-publish-status").selectOption("PUBLISHED");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.locator(".news-article-hero .news-badge.published")).toBeVisible();
  expect(saved.body.status).toBe("PUBLISHED");
  expect(saved.etag).toBe('"2"');
});

test("a quiet socket receiving heartbeats stays connected without extra REST reads", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  let connection, sockets = 0, reads = 0, title = fixture.title;
  await page.route("**/api/v1/news?*", route => {
    reads++;
    return route.fulfill({ json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 } });
  });
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    connection = socket;
    sockets++;
    socket.onMessage(() => socket.send('{"type":"READY","heartbeatIntervalMs":25000}'));
  });
  await page.goto("/#news");
  const ready = page.getByRole("status").filter({ hasText: "Tự động cập nhật" });
  await expect(ready).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const before = reads;
  for (let tick = 0; tick < 24; tick++) {
    await page.clock.fastForward(25000);
    connection.send('{"type":"HEARTBEAT"}');
  }
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(50);
  await expect(ready).toBeVisible();
  expect(reads).toBe(before);
  expect(sockets).toBe(1);

  title = "Tin mới sau khi nhận heartbeat";
  connection.send('{"type":"NEWS_CHANGED"}');
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  expect(reads).toBe(before + 1);
  expect(sockets).toBe(1);
});

test("repeated READY then missing heartbeats backs off until sustained traffic", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-12T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-12T00:01:00Z"));
  await setup(page, "STAFF");
  const sockets = [];
  const ready = page.getByRole("status").filter({ hasText: "Tự động cập nhật" });
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    sockets.push(socket);
    socket.onMessage(() => socket.send('{"type":"READY","heartbeatIntervalMs":5000}'));
  });
  await page.goto("/#news");
  await expect(page.getByRole("button", { name: /^Tài khoản / })).toBeVisible();
  await page.clock.runFor(10);
  await expect(ready).toBeVisible();
  for (const [index, delay] of [1000, 2000, 4000].entries()) {
    await page.clock.fastForward(20000);
    await expect(ready).toHaveCount(0);
    await page.clock.runFor(delay - 1);
    expect(sockets).toHaveLength(index + 1);
    await page.clock.runFor(1);
    await expect.poll(() => sockets.length).toBe(index + 2);
    await expect(ready).toBeVisible();
  }

  await page.clock.runFor(15000);
  sockets[3].send('{"type":"HEARTBEAT"}');
  await page.clock.runFor(6000);
  sockets[3].send('{"type":"NEWS_CHANGED"}');
  await page.clock.runFor(1);
  await expect(ready).toBeVisible();
  await page.clock.fastForward(20000);
  await expect(ready).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect.poll(() => sockets.length).toBe(5);
});

test("a half-open visible socket recovers after missed heartbeats and reloads missed news", async ({ page }) => {
  await setup(page, "STAFF");
  await page.clock.install();
  const sockets = [];
  const releaseReconnect = Promise.withResolvers();
  let title = fixture.title, accountChecks = 0, revokeSecond = false;
  await page.route("**/api/v1/home/account", route => {
    accountChecks++;
    return route.fulfill(revokeSecond
      ? { status: 403, json: {} }
      : { json: { id: "1", name: "Staff fixture", role: "STAFF" } });
  });
  await page.route("**/api/v1/news?*", route => route.fulfill({
    json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 },
  }));
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    const attempt = sockets.push(socket);
    socket.onMessage(async () => {
      if (attempt === 2) await releaseReconnect.promise;
      socket.send('{"type":"READY","heartbeatIntervalMs":25000}');
    });
  });
  await page.goto("/#news");
  const ready = page.getByRole("status").filter({ hasText: "Tự động cập nhật" });
  const reconnecting = page.getByRole("status").filter({ hasText: "Đang đồng bộ" });
  await expect(ready).toBeVisible();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();

  // Frames stop arriving while the socket stays OPEN and the tab stays visible.
  title = "Tin mới khi đường truyền nửa mở";
  await page.clock.fastForward(59000);
  await expect(ready).toBeVisible();
  expect(sockets).toHaveLength(1);

  await page.clock.fastForward(1100);
  await expect(reconnecting).toBeVisible();
  await expect(ready).toHaveCount(0);

  await page.clock.fastForward(1100);
  await expect.poll(() => sockets.length).toBe(2);
  releaseReconnect.resolve();
  await expect(ready).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // Recovery still respects 1008 policy close and stops when the session is revoked.
  const checksBefore = accountChecks;
  revokeSecond = true;
  sockets[1].close({ code: 1008, reason: "Session revoked" });
  await expect.poll(() => accountChecks).toBeGreaterThan(checksBefore);
  await expect(page.getByText("Đăng nhập để xem những tin tức dành cho bạn.")).toBeVisible();
  await page.clock.fastForward(65000);
  expect(sockets).toHaveLength(2);
});

test("two clients (ADMIN and STAFF) synchronize live updates and recover from a dropped path", async ({ browser, baseURL }) => {
  const posts = [fixture];
  let nextId = 2;
  let staffSocket = null;
  let dropFrames = false;

  const adminContext = await browser.newContext({ baseURL });
  const staffContext = await browser.newContext({ baseURL });
  const adminPage = await adminContext.newPage();
  const staffPage = await staffContext.newPage();
  try {
    await setup(adminPage, "ADMIN");
    await setup(staffPage, "STAFF");
    await staffPage.clock.install();

    await adminPage.route("**/api/v1/news", async route => {
      if (route.request().method() !== "POST") return route.fallback();
      const body = route.request().postDataJSON();
      const created = {
        ...fixture,
        id: String(nextId++),
        title: body.title,
        summary: body.summary,
        body: body.body,
        slug: body.slug ?? `tin-${nextId}`,
        status: body.status,
        audiences: body.audiences,
        images: [],
        version: 0,
      };
      posts.unshift(created);
      await route.fulfill({ status: 201, json: created, headers: { ETag: '"0"' } });
      if (!dropFrames && staffSocket && created.status === "PUBLISHED" && created.audiences.includes("STAFF")) {
        staffSocket.send('{"type":"NEWS_CHANGED"}');
      }
    });
    await adminPage.route("**/api/v1/news/*", route => {
      if (route.request().method() !== "GET") return route.fallback();
      const postId = route.request().url().split("/").pop();
      const found = posts.find(item => item.id === postId) ?? posts[0];
      return route.fulfill({ json: found, headers: { ETag: `"${found.version}"` } });
    });

    await staffPage.route("**/api/v1/news?*", route => {
      const visible = posts.filter(item => item.status === "PUBLISHED" && item.audiences.includes("STAFF"));
      return route.fulfill({
        json: { content: visible, totalElements: visible.length, totalPages: 1, last: true, page: 0, size: 6 },
      });
    });
    await staffPage.routeWebSocket("**/api/v1/news/events", ws => {
      staffSocket = ws;
      ws.onMessage(() => ws.send('{"type":"READY","heartbeatIntervalMs":25000}'));
    });

    await staffPage.goto("/#news");
    await expect(staffPage.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
    await expect(staffPage.getByRole("heading", { name: fixture.title })).toBeVisible();

    // 1. Live delivery: ADMIN publishes -> STAFF updates immediately.
    await adminPage.goto("/#news/new");
    await adminPage.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Tin đồng bộ tức thời");
    await adminPage.getByLabel("Nội dung").fill("Nội dung thông báo ca sáng.");
    await adminPage.getByLabel("Trạng thái", { exact: true }).selectOption("PUBLISHED");
    await adminPage.getByRole("checkbox", { name: /Nhân viên/ }).check();
    await adminPage.getByRole("button", { name: "Đăng tin", exact: true }).click();
    await expect(adminPage).toHaveURL(/#news\/2$/);
    await expect(staffPage.getByRole("heading", { name: "Tin đồng bộ tức thời" })).toBeVisible();

    // 2. Half-open drop: STAFF misses frames while ADMIN publishes -> STAFF detects missed heartbeat and reconciles.
    dropFrames = true;
    await adminPage.goto("/#news/new");
    await adminPage.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Tin phục hồi sau rớt gói");
    await adminPage.getByLabel("Nội dung").fill("Nội dung đồng bộ sau reconnect.");
    await adminPage.getByLabel("Trạng thái", { exact: true }).selectOption("PUBLISHED");
    await adminPage.getByRole("checkbox", { name: /Nhân viên/ }).check();
    await adminPage.getByRole("button", { name: "Đăng tin", exact: true }).click();
    await expect(adminPage).toHaveURL(/#news\/3$/);
    await expect(staffPage.getByRole("heading", { name: "Tin phục hồi sau rớt gói" })).toHaveCount(0);

    await staffPage.clock.fastForward(60500);
    await expect(staffPage.getByRole("status").filter({ hasText: "Đang đồng bộ" })).toBeVisible();
    dropFrames = false;
    await staffPage.clock.fastForward(1100);
    await expect(staffPage.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
    await expect(staffPage.getByRole("heading", { name: "Tin phục hồi sau rớt gói" })).toBeVisible();
  } finally {
    await adminContext.close();
    await staffContext.close();
  }
});

test("list, detail, archive dialog and editor avoid overflow, overlap and clipping across breakpoints", async ({ page }) => {
  await setup(page);
  const longTitle = `Tin-tuc-dai-khong-khoang-trang-${"a".repeat(80)}`;
  const longSlug = `duong-dan-doi-soat-${"b".repeat(140)}`;
  const longArticle = {
    ...fixture,
    title: longTitle,
    summary: `Tom-tat-rat-dai-${"c".repeat(120)}`,
    body: `Noi-dung-rat-dai-${"d".repeat(160)}`,
  };
  await page.route("**/api/v1/news?*", route => route.fulfill({
    json: { content: [longArticle], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 },
  }));
  await page.route(`**/api/v1/news/${fixture.id}`, route => route.fulfill({ json: longArticle, headers: { ETag: '"0"' } }));

  const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const breakpoints = [320, 390, 619, 620, 621, 768, 899, 900, 901, 1440];

  // 1. Admin list + toolbar + long card title.
  await page.goto("/#news");
  await expect(page.getByRole("heading", { name: longTitle })).toBeVisible();
  for (const width of breakpoints) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `list overflow at ${width}px`).toBe(true);
    const boxes = await page.evaluate(() => {
      const rect = selector => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return {
        status: rect("#news-filter-status"),
        sort: rect("#news-filter-sort"),
        refresh: rect(".news-toolbar .news-button"),
        title: rect("#news-title"),
        create: rect(".news-heading .news-button"),
      };
    });
    for (const [name, box] of Object.entries(boxes)) {
      expect(box, `${name} box at ${width}px`).not.toBeNull();
      expect(box.left, `${name} left at ${width}px`).toBeGreaterThanOrEqual(-1);
      expect(box.right, `${name} right at ${width}px`).toBeLessThanOrEqual(width + 1);
    }
    expect(boxes.status.width, `status select width at ${width}px`).toBeGreaterThanOrEqual(100);
    expect(boxes.sort.width, `sort select width at ${width}px`).toBeGreaterThanOrEqual(100);
    expect(overlaps(boxes.status, boxes.sort), `status/sort overlap at ${width}px`).toBe(false);
    expect(overlaps(boxes.sort, boxes.refresh), `sort/refresh overlap at ${width}px`).toBe(false);
    expect(overlaps(boxes.title, boxes.create), `title/create overlap at ${width}px`).toBe(false);
  }

  // 2. Detail + archive dialog geometry & Escape focus return.
  await page.goto(`/#news/${fixture.id}`);
  await expect(page.getByRole("heading", { name: longTitle })).toBeVisible();
  for (const width of [320, 619, 620, 621, 899, 900, 901, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `detail overflow at ${width}px`).toBe(true);
    const archiveButton = page.getByRole("button", { name: "Lưu trữ tin", exact: true });
    await archiveButton.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const dialogMetrics = await dialog.evaluate(el => {
      const box = el.getBoundingClientRect();
      const buttons = [...el.querySelectorAll("button")].map(btn => btn.getBoundingClientRect());
      return {
        left: box.left, right: box.right,
        first: { left: buttons[0].left, right: buttons[0].right, top: buttons[0].top, bottom: buttons[0].bottom },
        second: { left: buttons[1].left, right: buttons[1].right, top: buttons[1].top, bottom: buttons[1].bottom },
      };
    });
    expect(dialogMetrics.left, `dialog left at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(dialogMetrics.right, `dialog right at ${width}px`).toBeLessThanOrEqual(width + 1);
    expect(overlaps(dialogMetrics.first, dialogMetrics.second), `dialog buttons overlap at ${width}px`).toBe(false);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(archiveButton).toBeFocused();
  }

  // 3. Editor layout + slug aria-invalid + long recovery slug wrapping.
  await page.goto("/#news/new");
  const slugInput = page.getByLabel("Đường dẫn riêng", { exact: true });
  await page.getByRole("textbox", { name: /^Tiêu đề/ }).fill("Tiêu đề hợp lệ");
  await page.getByLabel("Nội dung").fill("Nội dung hợp lệ");
  await page.getByRole("checkbox", { name: /Nhân viên/ }).check();
  await slugInput.fill("Khong hop le!");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(slugInput).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#news-slug-help")).toContainText("Đường dẫn chỉ gồm chữ thường");
  await slugInput.fill("hop-le-123");
  await expect(slugInput).toHaveAttribute("aria-invalid", "false");

  for (const width of breakpoints) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `editor overflow at ${width}px`).toBe(true);
    const grid = await page.evaluate(() => {
      const main = document.querySelector(".news-editor-main").getBoundingClientRect();
      const side = document.querySelector(".news-editor-sidebar").getBoundingClientRect();
      return {
        main: { left: main.left, right: main.right, top: main.top, bottom: main.bottom },
        side: { left: side.left, right: side.right, top: side.top, bottom: side.bottom },
      };
    });
    expect(overlaps(grid.main, grid.side), `editor main/sidebar overlap at ${width}px`).toBe(false);
    if (width <= 620) expect(grid.side.top, `editor stacked at ${width}px`).toBeGreaterThanOrEqual(grid.main.bottom - 1);
    else expect(grid.side.left, `editor side-by-side at ${width}px`).toBeGreaterThanOrEqual(grid.main.right - 1);
  }

  // Long unbroken pending slug in recovery alert does not overflow 320px.
  await page.evaluate(slug => sessionStorage.setItem("lecker_news_pending:1", JSON.stringify({ slug, body: null })), longSlug);
  await page.reload();
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(page.getByText(longSlug)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "recovery slug overflow at 320px").toBe(true);
});

test("waking from device sleep where monotonic time paused still reconnects a stale socket", async ({ page }) => {
  await setup(page, "STAFF");
  let sockets = 0, title = fixture.title;
  await page.addInitScript(() => {
    const baseWall = Date.now();
    const baseMono = performance.now();
    window.__wallOffsetMs = 0;
    Date.now = () => baseWall + window.__wallOffsetMs;
    performance.now = () => baseMono + 50;
  });
  await page.route("**/api/v1/news?*", route => route.fulfill({
    json: { content: [{ ...fixture, title }], totalElements: 1, totalPages: 1, last: true, page: 0, size: 6 },
  }));
  await page.routeWebSocket("**/api/v1/news/events", socket => {
    sockets++;
    socket.onMessage(() => socket.send('{"type":"READY","heartbeatIntervalMs":25000}'));
  });
  await page.goto("/#news");
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  expect(sockets).toBe(1);

  title = "Tin mới sau khi thiết bị thức dậy";
  await page.evaluate(() => {
    window.__wallOffsetMs = 40000;
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await expect.poll(() => sockets).toBe(2);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Tự động cập nhật" })).toBeVisible();
});

test("archive error focuses the alert and uncertain edit guards navigation even when unchanged", async ({ page }) => {
  await setup(page);
  await page.route(`**/api/v1/news/${fixture.id}`, route => {
    if (route.request().method() === "DELETE") return route.fulfill({ status: 412, json: {} });
    if (route.request().method() === "PUT") return route.abort("connectionreset");
    return route.fulfill({ json: fixture, headers: { ETag: '"0"' } });
  });

  // 1. Archive failure moves focus to the alert instead of dropping focus when the trigger disables.
  await page.goto(`/#news/${fixture.id}`);
  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận lưu trữ" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Phiên bản bài viết đã thay đổi");
  await expect(alert).toBeFocused();

  // 2. Submitting an unchanged edit whose PUT drops still guards navigation to protect recovery state.
  await page.goto(`/#news/${fixture.id}/edit`);
  await expect(page.getByRole("textbox", { name: /^Tiêu đề/ })).toHaveValue(fixture.title);
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Chưa xác nhận được kết quả lưu bài");
  const prompts = [];
  page.once("dialog", async dialog => { prompts.push(dialog.message()); await dialog.dismiss(); });
  await page.getByRole("link", { name: "Hủy và quay lại" }).click();
  expect(prompts).toEqual([expect.stringContaining("thay đổi chưa lưu")]);
  await expect(page).toHaveURL(new RegExp(`#news/${fixture.id}/edit$`));
});

test("customer and admin news lists have zero WCAG 2A/2AA axe violations", async ({ page }) => {
  await setup(page, "CUSTOMER");
  await page.goto("/#news");
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  const customerFeedAxe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(customerFeedAxe.violations, "customer feed a11y").toEqual([]);

  await setup(page, "ADMIN");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Quản lý tin tức" })).toBeVisible();
  const adminListAxe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(adminListAxe.violations, "admin list a11y").toEqual([]);
});

test("news detail, archive dialog and editor validation have zero WCAG 2A/2AA axe violations", async ({ page }) => {
  await setup(page, "ADMIN");
  await page.goto(`/#news/${fixture.id}`);
  await expect(page.getByRole("heading", { name: fixture.title })).toBeVisible();
  const detailAxe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(detailAxe.violations, "detail a11y").toEqual([]);

  await page.getByRole("button", { name: "Lưu trữ tin", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const dialogAxe = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(dialogAxe.violations, "archive dialog a11y").toEqual([]);
  await page.keyboard.press("Escape");

  await page.goto("/#news/new");
  await page.getByRole("button", { name: "Lưu bản nháp", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  const editorAxe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(editorAxe.violations, "editor validation a11y").toEqual([]);
});
