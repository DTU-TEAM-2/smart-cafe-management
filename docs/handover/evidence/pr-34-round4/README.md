# Minh chứng kiểm thử và giao diện của PR #34

Nhánh `bugfix/cf-22_news-reliability`, đã đồng bộ chính thức với `develop@6e1ac52` (bao gồm PR #33 và PR #35 đã merge).

## Giao diện

| Màn hình | Điều được kiểm tra |
| --- | --- |
| [Bảng tin desktop](01-bang-tin-desktop.jpg) | Banner, danh sách thật từ REST, sắp xếp, ảnh giữ chỗ của bài chưa có ảnh và header/footer chính thức trên `develop`. |
| [Chi tiết bài trên mobile](02-chi-tiet-mobile.jpg) | Nội dung bài dành cho khách hàng và bố cục hẹp 390px với footer chính thức trên `develop`. |
| [Trình soạn desktop](03-trinh-soan-desktop.jpg) | ADMIN đọc bài có sẵn, thấy nội dung, trạng thái, nhóm nhận tin, đường dẫn riêng và khu vực ảnh. |

Các ảnh được chụp độc lập trên Chromium từ chính HEAD của PR #34 sau khi đồng bộ `develop@6e1ac52` (không dùng bản ghép thử từ PR mở). Màn hình Tin tức đọc từ Spring Boot và MySQL 8.0.44 trong schema cô lập có hậu tố `_test`. Tài khoản và hai bài viết là dữ liệu tổng hợp. Ảnh giữ chỗ minh họa bài chưa có ảnh đại diện.

## Khắc phục các điểm review (34-F01 đến 34-F04)

- **34-F01 · WebSocket heartbeat & phát hiện đường truyền nửa mở sau READY.** `NewsSocket` thông báo `heartbeatIntervalMs` (mặc định 25000 ms, cấu hình `smartcafe.news.socket.heartbeat-interval-ms`, hợp lệ `0` hoặc `5000..300000`) trong khung `READY` và gửi `{"type":"HEARTBEAT"}` qua executor `heartbeat` riêng (cách ly hoàn toàn với hàng đợi gửi `NEWS_CHANGED`, luôn tái kiểm quyền `STAFF` trước khi gửi, đóng kết nối lỗi để giải phóng slot). `useNewsSocket` giữ nguyên 1 socket và không tải lại REST khi nhận `HEARTBEAT` định kỳ; khi đường truyền nửa mở ngừng chuyển khung quá `2 * heartbeatIntervalMs + 10s` trên tab đang hiển thị (hoặc sau khi thiết bị ngủ/tỉnh dậy dù monotonic clock tạm dừng), client chuyển khỏi trạng thái sẵn sàng, kết nối lại theo backoff (giữ nguyên xác minh 1008) và tải lại REST khi nhận `READY` mới.
- **34-F02 · Minh chứng UI độc lập.** Cả 3 ảnh ở trên được chụp trực tiếp từ PR #34 sau khi đồng bộ `develop@6e1ac52`.
- **34-F03 · Kiểm thử responsive, accessibility và cross-browser.** Bổ sung kiểm tra overflow, overlap, clipping, toolbar đọc được, hộp thoại lưu trữ (Escape trả focus đúng trên cả Chromium, Firefox và WebKit; lỗi lưu trữ chuyển focus vào `role="alert"`), tiêu đề/slug dài, `aria-invalid` cho trường đường dẫn riêng và kiểm toán WCAG 2A/2AA bằng `@axe-core/playwright` (0 vi phạm) tại đủ các mốc `320, 390, 619, 620, 621, 768, 899, 900, 901, 1440`px.
- **34-F04 · Đồng bộ `develop` (PR #33 + #35).** Giữ trọn cơ chế tạm ẩn `NewsEditor` theo phiên, chặn request khi phiên chưa xác minh, giữ nháp qua recheck, bảo vệ điều hướng cả khi `editUncertain` chưa sửa trường, kiểm tra audience/phân trang/ETag/operation lock và hành vi footer/login mới.

## Kết quả chạy local

| Lệnh | Môi trường | Kết quả |
| --- | --- | --- |
| `node scripts/skills.mjs check <develop-sha>`, `skills.test.mjs`, `git-flow.test.mjs`, `git diff --check` | Node 22.19 | Đạt (17 skills, 16 routes, 169 file inherited OK; 9 + 8 test đạt). |
| `npm run lint`, `npm run test:unit`, `npm run build` | Node 22.19, Vite production | 0 cảnh báo/lỗi lint, 36/36 unit đạt, build thành công. |
| `npx playwright test tests/news.spec.js tests/login.spec.js tests/home-news-shell.spec.js` | Chromium desktop & mobile | 152/152 lượt đầy đủ + 12/12 lượt xác minh sau cập nhật focus/axe (0 lỗi; gồm heartbeat 10 phút, half-open recovery, wake-from-sleep, 2 máy khách ADMIN/STAFF, 10 mốc breakpoint và 0 vi phạm WCAG 2A/2AA axe-core). |
| Cross-browser Playwright (`news.spec.js` + `home-news-shell.spec.js`) | Firefox & WebKit desktop | 52/58 lượt đầu phát hiện lỗi trả focus `<dialog>` (WebKit) và focus alert (Firefox/WebKit); sau khi sửa đạt 12/12 ca xác minh lại trên cả Firefox và WebKit. |
| `npx playwright test tests/header.spec.js tests/home.spec.js tests/menu.spec.js tests/menu-admin.spec.js tests/menu-regression.spec.js` | Chromium desktop & mobile | 149 đạt, 5 skip desktop-only ở mobile, 0 lỗi. |
| `mvnw.cmd -o -B -ntp "-Dtest=**/news/*Test.java" verify` | Java 21, MySQL 8.0.44 cô lập (`*_test`, UTC) | 92/92 đạt, 0 lỗi, 0 skip (gồm 15 `NewsSocketBudgetTest` cách ly hàng đợi heartbeat và 24 `NewsReviewMySqlTest`). |
| Smoke 2 máy khách live (Chromium ADMIN + STAFF + Vite preview + Spring Boot + MySQL 8.0.44 `*_test`) | `heartbeat-interval-ms=5000` | STAFF nhận `READY` kèm `heartbeatIntervalMs`, nhận `HEARTBEAT` thực từ server trên 1 socket, sau đó ADMIN đăng tin và STAFF nhận `NEWS_CHANGED` tự cập nhật bài mới không cần tải lại thủ công. |

Ghi chú giới hạn môi trường: cấu hình timeout của reverse proxy triển khai thực tế vẫn cần đối chiếu theo môi trường hạ tầng khi rollout. CI của bản cập nhật được ghi trực tiếp trên [trang kiểm tra PR #34](https://github.com/DTU-TEAM-2/smart-cafe-management/pull/34/checks).
