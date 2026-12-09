# DT2-11 — minh chứng local ngày 02/12/2026

- `desktop.png`, `mobile.png`: ảnh nguyên bản từ Playwright `tables-integration.spec.js`, route production `#admin-tables` sau thêm/sửa/reload. API fixture trong browser; không phải bằng chứng browser→backend→MySQL live. Đã xem ảnh desktop/mobile.
- `test-results.png`: ảnh trình bày các dòng kết quả thật trích từ log lệnh đã chạy; không phải ảnh CI hoặc ảnh terminal. Full Maven: 519 tests, 0 failures/errors, 1 skip; bản cuối affected MySQL: 27/27; browser regression 94/94; ảnh bản cuối 4/4 và unit 33/33. Skip là MenuBrowserIntegrationTest do thiếu MENU_BROWSER_TEST.

Backend dùng Spring MockMvc + MySQL 8.0.46 trên schema riêng `_test`. Lệnh, phạm vi revision và giới hạn tại [bàn giao](../../dt2-11-backend-integration.md). Chỉ ảnh được chọn cho PR; không đưa log toàn bộ, credentials, DB exports hoặc build output vào Git.
