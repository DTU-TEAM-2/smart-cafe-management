import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function addTable(page, id, state = "Nội dung State thử") {
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  await page.getByLabel("Mã bàn *", { exact: true }).fill(id);
  await page.getByLabel("Tình trạng *", { exact: true }).fill(state);
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
}

test("adds, rejects missing/duplicate fields, edits only selected table and resets on reload without API/storage", async ({ page }) => {
  const apiCalls = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
  await page.goto("/preview/tables");
  await expect(page.getByRole("heading", { name: "Chưa có bàn trong bản thử" })).toBeVisible();
  await page.getByRole("button", { name: "Sửa bàn", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Vui lòng chọn một bàn");
  await page.getByRole("button", { name: "Xóa bàn", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Mã bàn *", { exact: true }).fill("  T-01  ");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Trạng thái thử A");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toHaveAttribute("aria-pressed", "true");
  await addTable(page, "t-01");
  await expect(page.getByRole("alert")).toContainText("ID đã tồn tại");
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toHaveCount(1);
  await page.getByLabel("Mã bàn *", { exact: true }).fill("T-02");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveAttribute("readonly", "");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("State đã sửa");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01 State đã sửa/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /T-02 Nội dung State thử/ })).toBeVisible();
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chưa có bàn trong bản thử" })).toBeVisible();
  expect(apiCalls).toEqual([]);
});

test("searches ID/State, handles no result/empty keyword and Show List Table", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Khu A");
  await addTable(page, "T-02", "Khu B");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("nhập từ khóa");
  await page.getByRole("searchbox").fill("t-01");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn bàn T-02", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Tìm theo", exact: true }).selectOption("state");
  await page.getByRole("searchbox").fill("KHU b");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn T-02", exact: true })).toBeVisible();
  await page.getByRole("searchbox").fill("không có");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Không tìm thấy bàn" })).toBeVisible();
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Chọn bàn/ })).toHaveCount(2);
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await page.screenshot({ path: test.info().outputPath("tables-overview.png"), fullPage: true });
});

test("cancel, Escape and keyboard focus protect selection during removal", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01");
  const remove = page.getByRole("button", { name: "Xóa bàn", exact: true });
  await remove.click();
  const dialog = page.getByRole("dialog");
  const cancel = dialog.getByRole("button", { name: "Hủy xóa", exact: true });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toBeVisible();
  await remove.click();
  await cancel.click();
  await expect(remove).toBeFocused();
  await remove.click();
  await dialog.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chưa có bàn trong bản thử" })).toBeVisible();
  await expect(remove).toBeFocused();
  await page.getByRole("button", { name: "Sửa bàn", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Vui lòng chọn một bàn");
});

test("pagination keeps new and edited rows visible and clamps after deletion", async ({ page }) => {
  await page.goto("/preview/tables");
  for (let index = 1; index <= 11; index++) await addTable(page, `T-${index}`);
  await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn bàn T-11", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Chọn bàn T-11", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Edited on page two");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /T-11 Edited on page two/ })).toBeVisible();
  await page.getByRole("button", { name: "Xóa bàn", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByText("Trang 1 / 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Chọn bàn/ })).toHaveCount(10);
});

test("accessible responsive layout supports long content and modal", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "Bàn-" + "A".repeat(65), "Nội dung State thử ".repeat(8));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Xóa bàn", exact: true }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: test.info().outputPath("tables.png"), fullPage: true });
});

test("production excludes the table preview", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("http://127.0.0.1:15174/preview/tables");
  await expect(page.getByRole("heading", { name: "Quản lý bàn", exact: true })).toHaveCount(0);
  await expect(page.getByText("Bản thử giao diện độc lập", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Xem trạng thái bị giới hạn theo quyền", { exact: true })).toHaveCount(0);
});

test("restricted permission design has inert actions without an identity or persistence", async ({ page }) => {
  const apiCalls = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "State thử");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Draft giữ khi xem quyền");
  const disclosure = page.getByText("Xem trạng thái bị giới hạn theo quyền", { exact: true });
  await disclosure.focus();
  await page.keyboard.press("Enter");
  const restricted = page.getByRole("region", { name: "Không có quyền quản lý bàn", exact: true });
  await expect(restricted).toBeVisible();
  await expect(restricted).toContainText("Chỉ ADMIN được mở màn quản lý bàn");
  await expect(restricted).toContainText("STAFF xem bàn tại màn bán hàng");
  await expect(restricted).toContainText("không xác định tài khoản hoặc kiểm tra quyền thực tế");
  const buttons = restricted.getByRole("button");
  await expect(buttons).toHaveCount(3);
  for (const button of await buttons.all()) {
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-describedby", "table-restricted-reason");
    await button.evaluate(element => element.click());
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Draft giữ khi xem quyền");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  expect(apiCalls).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("tables-restricted-state.png"), fullPage: true });
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(restricted).not.toBeVisible();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Draft giữ khi xem quyền");
  await expect(page.getByRole("button", { name: "Thêm bàn", exact: true })).toBeEnabled();
});

test("dirty edit survives cancelled selection and discards only after confirmation", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Saved one");
  await addTable(page, "T-02", "Saved two");
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Unsaved state");
  await page.getByRole("button", { name: "Chọn bàn T-02", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await expect(dialog.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Bỏ thay đổi", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Unsaved state");
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Chọn bàn T-02", exact: true }).click();
  await dialog.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Saved two");
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Saved one");
});

test("dirty add and edit guard every action that replaces the editor", async ({ page }) => {
  await page.goto("/preview/tables");
  for (let i = 1; i <= 11; i++) await addTable(page, `T-${i}`);
  const confirm = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await state.fill("Draft on page two");
  const actions = [
    () => page.getByRole("button", { name: "Trang trước", exact: true }).click(),
    () => page.getByRole("button", { name: "Thêm bàn", exact: true }).click(),
    () => page.getByRole("button", { name: "Xóa bàn", exact: true }).click(),
    () => page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click(),
    async () => { await page.getByRole("searchbox").fill("T-1"); await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click(); },
    () => page.getByRole("button", { name: "Hủy", exact: true }).click(),
    () => page.getByRole("link", { name: "Về trang chủ", exact: true }).click(),
  ];
  for (const action of actions) {
    await action();
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
    await expect(state).toHaveValue("Draft on page two");
    await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  await confirm.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await page.getByLabel("Mã bàn *", { exact: true }).fill("NEW-DRAFT");
  await state.fill("New draft");
  // Re-entering Add does not replace an already-open new form.
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await confirm.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveValue("NEW-DRAFT");
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await confirm.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Trang 1 / 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveValue("");
  await page.getByLabel("Mã bàn *", { exact: true }).fill("Draft before next page");
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await confirm.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveValue("Draft before next page");
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await confirm.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
});

test("saved edits remain visible from filtered results and restoring draft is not dirty", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Saved one");
  await addTable(page, "T-02", "Saved two");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Temporary");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Saved two");
  await page.getByRole("searchbox").fill("t-01");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Edited filtered");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01 Edited filtered/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn bàn T-02", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("failed saves keep dirty add drafts and check duplicates outside filtered results", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "First saved");
  await addTable(page, "T-02", "Second saved");
  await page.getByRole("searchbox").fill("t-02");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn T-01", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm bàn", exact: true }).click();
  const id = page.getByLabel("Mã bàn *", { exact: true });
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await id.fill("  t-01  ");
  await state.fill("Duplicate draft");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("ID đã tồn tại");
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(id).toHaveValue("  t-01  ");
  await expect(state).toHaveValue("Duplicate draft");
  await id.fill("T-03");
  await state.fill("   ");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(state).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Chọn bàn T-02", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(guard).toHaveCount(0);
  await expect(id).toHaveValue("T-03");
  await state.fill("Recovered draft");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Chọn bàn/ })).toHaveCount(3);
  await expect(page.getByRole("row", { name: /T-01 First saved/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /T-03 Recovered draft/ })).toBeVisible();
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("discarding edit before removal then cancelling removal restores a clean original editor", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Original");
  const state = page.getByLabel("Tình trạng *", { exact: true });
  const remove = page.getByRole("button", { name: "Xóa bàn", exact: true });
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await state.fill("Draft before remove");
  await remove.click();
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(state).toHaveValue("Draft before remove");
  await expect(page.getByRole("dialog", { name: "Xóa bàn T-01?" })).toHaveCount(0);
  await remove.click();
  await guard.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Xóa bàn T-01?" });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Hủy xóa", exact: true }).click();
  await expect(state).toHaveValue("Original");
  await expect(page.getByRole("row", { name: /T-01 Original/ })).toBeVisible();
  // A fresh edit must be tracked after the previous draft was discarded.
  await state.fill("Second draft");
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(guard).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(state).toHaveValue("Second draft");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await remove.click();
  await expect(guard).toHaveCount(0);
  await confirmation.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chưa có bàn trong bản thử", exact: true })).toBeVisible();
});

test("empty search and non-destructive controls keep dirty edit and saved rows intact", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Original");
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await state.fill("Still a draft");
  await page.getByRole("searchbox").fill("   ");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("nhập từ khóa");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Chọn bàn T-01", exact: true }).click();
  await page.getByRole("button", { name: "Sửa bàn", exact: true }).click();
  await expect(state).toBeFocused();
  await page.getByRole("combobox", { name: "Tìm theo", exact: true }).selectOption("state");
  const disclosure = page.getByText("Xem trạng thái bị giới hạn theo quyền", { exact: true });
  await disclosure.click();
  await disclosure.click();
  await expect(state).toHaveValue("Still a draft");
  await expect(page.getByRole("row", { name: /T-01 Original/ })).toBeVisible();
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01 Original/ })).toBeVisible();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveCount(0);
});

test("removing the last filtered page row clamps the page and preserves hidden tables", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "Hidden", "Other group");
  for (let index = 1; index <= 11; index++) await addTable(page, `Group-${index}`, "Selected group");
  await page.getByRole("combobox", { name: "Tìm theo", exact: true }).selectOption("state");
  await page.getByRole("searchbox").fill("selected group");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(page.getByText("Trang 2 / 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Chọn bàn Group-11", exact: true }).click();
  await page.getByRole("button", { name: "Xóa bàn", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByText("Trang 1 / 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Chọn bàn/ })).toHaveCount(10);
  await page.getByRole("button", { name: "Hiển thị tất cả", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn Hidden", exact: true })).toBeVisible();
  await expect(page.getByText("Trang 1 / 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chọn bàn Group-10", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chọn bàn Group-11", exact: true })).toHaveCount(0);
});
