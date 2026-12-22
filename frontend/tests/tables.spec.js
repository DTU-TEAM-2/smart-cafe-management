import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function addTable(page, id, state = "Nội dung State thử") {
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  await page.getByLabel("Mã bàn *", { exact: true }).fill(id);
  await page.getByLabel("Tình trạng *", { exact: true }).fill(state);
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
}

test("adds, rejects missing/duplicate fields, edits only selected table and resets on reload without API/storage", async ({ page }) => {
  const apiCalls = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
  await page.goto("/preview/tables");
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào." })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Sửa|Xóa) bàn/ })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Mã bàn *", { exact: true }).fill("  T-01  ");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Trạng thái thử A");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("rowheader", { name: "T-01", exact: true })).toBeVisible();
  await addTable(page, "t-01");
  await expect(page.getByRole("alert")).toContainText("ID đã tồn tại");
  await expect(page.getByRole("rowheader", { name: "T-01", exact: true })).toHaveCount(1);
  await page.getByLabel("Mã bàn *", { exact: true }).fill("T-02");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await page.getByRole("button", { name: "Sửa bàn T-01", exact: true }).click();
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveAttribute("readonly", "");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("State đã sửa");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01.*State đã sửa/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /T-02.*Nội dung State thử/ })).toBeVisible();
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào." })).toBeVisible();
  expect(apiCalls).toEqual([]);
});

test("searches ID/State, handles no result/empty keyword and Show List Table", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Khu A");
  await addTable(page, "T-02", "Khu B");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("rowheader", { name: /^T-/ })).toHaveCount(2);
  await page.getByRole("searchbox").fill("t-01");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-01", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-02", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Mã bàn *", { exact: true })).toHaveCount(0);
  await page.getByRole("searchbox").fill("KHU b");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-02", exact: true })).toBeVisible();
  await page.getByRole("searchbox").fill("không có");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Không tìm thấy bàn phù hợp." })).toBeVisible();
  await page.getByRole("button", { name: "Xóa từ khóa tìm kiếm", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /^Chọn bàn/ })).toHaveCount(2);
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.getByRole("button", { name: "Sửa bàn T-01", exact: true }).click();
  await page.screenshot({ path: test.info().outputPath("tables-overview.png"), fullPage: true });
});

test("cancel, Escape and keyboard focus protect selection during removal", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01");
  const remove = page.getByRole("button", { name: "Xóa bàn T-01", exact: true });
  await remove.click();
  const dialog = page.getByRole("dialog");
  const cancel = dialog.getByRole("button", { name: "Hủy xóa", exact: true });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  const close = dialog.getByRole("button", { name: "Đóng", exact: true });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-01", exact: true })).toBeVisible();
  await remove.click();
  await cancel.click();
  await expect(remove).toBeFocused();
  await remove.click();
  await dialog.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào." })).toBeVisible();
  await expect(remove).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Quản lý bàn & Mã QR" })).toBeFocused();
  await expect(page.getByRole("button", { name: /^Sửa bàn/ })).toHaveCount(0);
});

test("pagination keeps new and edited rows visible and clamps after deletion", async ({ page }) => {
  await page.goto("/preview/tables");
  for (let index = 1; index <= 11; index++) await addTable(page, `T-${index}`);
  await expect(page.getByRole("button", { name: "Trang 2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-11", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sửa bàn T-11", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Edited on page two");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Trang 2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("row", { name: /T-11.*Edited on page two/ })).toBeVisible();
  await page.getByRole("button", { name: "Xóa bàn T-11", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Trang 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("checkbox", { name: /^Chọn bàn/ })).toHaveCount(10);
});

test("accessible responsive layout supports long content and modal", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "Bàn-" + "A".repeat(65), "Nội dung State thử ".repeat(8));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: /^Xóa bàn Bàn-A/ }).click();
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

test("standalone preview has no authenticated operations or persistence", async ({ page }) => {
  const apiCalls = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
  await page.goto("/preview/tables");
  await expect(page.getByRole("complementary", { name: "Phạm vi bản thử" })).toContainText("không thay đổi dữ liệu của quán");
  await addTable(page, "T-01", "Tốt");
  await page.getByRole("button", { name: "Xem chi tiết và mã QR bàn T-01", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở phiên / lấy mã mời" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào." })).toBeVisible();
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  expect(apiCalls).toEqual([]);
});

test("dirty edit survives cancelled dismissal and discards only after confirmation", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Saved one");
  await addTable(page, "T-02", "Saved two");
  const edit = page.getByRole("button", { name: "Sửa bàn T-01", exact: true });
  await edit.click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Unsaved state");
  await page.keyboard.press("Escape");
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  const keep = guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true });
  await expect(keep).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(guard.getByRole("button", { name: "Đóng", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(keep).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(guard).toHaveCount(0);
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Unsaved state");
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await guard.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(edit).toBeFocused();
  await page.getByRole("button", { name: "Sửa bàn T-02", exact: true }).click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Saved two");
  await page.keyboard.press("Escape");
  await edit.click();
  await expect(page.getByLabel("Tình trạng *", { exact: true })).toHaveValue("Saved one");
});

test("dirty new form remains modal and guards all dismissal controls", async ({ page }) => {
  await page.goto("/preview/tables");
  const add = page.getByRole("button", { name: "Thêm bàn mới", exact: true });
  await add.click();
  const form = page.getByRole("dialog", { name: "Thêm bàn mới" });
  const id = form.getByLabel("Mã bàn *", { exact: true });
  const state = form.getByLabel("Tình trạng *", { exact: true });
  await id.fill("NEW-DRAFT");
  await state.fill("New draft");
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await expect(form).toHaveJSProperty("open", true);
  expect(await form.evaluate(node => node.matches(":modal"))).toBe(true);
  await expect(page.getByRole("searchbox").click({ trial: true, timeout: 750 })).rejects.toThrow();
  for (const dismiss of [form.getByRole("button", { name: "Hủy", exact: true }), form.getByRole("button", { name: "Đóng biểu mẫu bàn" })]) {
    await dismiss.click();
    await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
    await expect(id).toHaveValue("NEW-DRAFT");
    await expect(state).toHaveValue("New draft");
  }
  await page.keyboard.press("Escape");
  await guard.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(add).toBeFocused();
  await add.click();
  await expect(id).toHaveValue("");
  await expect(state).toHaveValue("");
});

test("saved edits remain visible from filtered results and restoring draft is not dirty", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Saved one");
  await addTable(page, "T-02", "Saved two");
  await page.getByRole("button", { name: "Sửa bàn T-02", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Temporary");
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Saved two");
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("t-01");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Sửa bàn T-01", exact: true }).click();
  await page.getByLabel("Tình trạng *", { exact: true }).fill("Edited filtered");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01.*Edited filtered/ })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-02", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("failed saves keep dirty add drafts and check duplicates outside filtered results", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "First saved");
  await addTable(page, "T-02", "Second saved");
  await page.getByRole("searchbox").fill("t-02");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn T-01", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm bàn mới", exact: true }).click();
  const id = page.getByLabel("Mã bàn *", { exact: true });
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await id.fill("  t-01  ");
  await state.fill("Duplicate draft");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("ID đã tồn tại");
  await page.keyboard.press("Escape");
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await guard.getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
  await expect(id).toHaveValue("  t-01  ");
  await expect(state).toHaveValue("Duplicate draft");
  await id.fill("T-03");
  await state.fill("   ");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(state).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");
  await expect(guard).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guard).toHaveCount(0);
  await expect(id).toHaveValue("T-03");
  await state.fill("Recovered draft");
  await page.getByRole("button", { name: "Lưu bàn mới", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /^Chọn bàn/ })).toHaveCount(3);
  await expect(page.getByRole("row", { name: /T-01.*First saved/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /T-03.*Recovered draft/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("discarding an edit before removing still presents the saved record", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Original");
  const edit = page.getByRole("button", { name: "Sửa bàn T-01", exact: true });
  await edit.click();
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await state.fill("Draft before remove");
  await page.keyboard.press("Escape");
  const guard = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await guard.getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  const remove = page.getByRole("button", { name: "Xóa bàn T-01", exact: true });
  await remove.click();
  const confirmation = page.getByRole("dialog", { name: "Xóa bàn T-01?" });
  await confirmSafeCancel(confirmation);
  await expect(page.getByRole("row", { name: /T-01.*Original/ })).toBeVisible();
  await edit.click();
  await expect(state).toHaveValue("Original");
  await state.fill("Second draft");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01.*Second draft/ })).toBeVisible();
  await remove.click();
  await confirmation.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Chưa có bàn nào." })).toBeVisible();
});

test("empty search and cancelled editing do not modify saved preview rows", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "T-01", "Original");
  await page.getByRole("searchbox").fill("   ");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01.*Original/ })).toBeVisible();
  await page.getByRole("button", { name: "Sửa bàn T-01", exact: true }).click();
  const state = page.getByLabel("Tình trạng *", { exact: true });
  await state.fill("Still a draft");
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" }).getByRole("button", { name: "Bỏ thay đổi", exact: true }).click();
  await expect(page.getByRole("row", { name: /T-01.*Original/ })).toBeVisible();
  await expect(state).toHaveCount(0);
});

async function confirmSafeCancel(confirmation) {
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Hủy xóa", exact: true }).click();
}

test("removing the last filtered page row clamps the page and preserves hidden tables", async ({ page }) => {
  await page.goto("/preview/tables");
  await addTable(page, "Hidden", "Other group");
  for (let index = 1; index <= 11; index++) await addTable(page, `Group-${index}`, "Selected group");
  await page.getByRole("searchbox").fill("selected group");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(page.getByRole("button", { name: "Trang 2", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Xóa bàn Group-11", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Trang 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("checkbox", { name: /^Chọn bàn/ })).toHaveCount(10);
  await page.getByRole("button", { name: "Xóa từ khóa tìm kiếm", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn Hidden", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Trang 1", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn Group-10", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Chọn bàn Group-11", exact: true })).toHaveCount(0);
});
