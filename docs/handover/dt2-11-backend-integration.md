# DT2-11 — backend và tích hợp, 02/12/2026

Người dùng yêu cầu tách FE và backend/tích hợp ngày 02/12/2026. PR #30 giữ FE trên `feature/dt2-11_table-management`: commit `92ef402` hoàn tác toàn bộ backend, cây Git giống `eeb65af`. Backend/tích hợp ở nhánh riêng `feature/dt2-11_backend-integration`, dựa trên nhánh FE; khôi phục bằng commit `bf968a0`, cây mã nguồn giống bản đã kiểm chứng `cdafe72`. Không rewrite lịch sử hoặc đưa cấu hình review local vào commit. [Ảnh minh chứng](evidence/dt2-11/README.md) thuộc phần backend/tích hợp.

PR backend được mở Draft theo dạng phụ thuộc để diff chỉ chứa backend và phần nối FE. Base tạm là nhánh FE #30 để review tách biệt theo yêu cầu; **không merge vào nhánh FE**. Sau khi FE merge, cần đồng bộ/chuyển base sang `develop`, xử lý ancestry nếu FE squash, rồi kiểm lại CI/diff và lấy hai approval theo Git Flow. Không xem base tạm hoặc CI local là đáp ứng merge policy.

Nguồn: Jira DT2-11 đọc lại trong phiên, [Word gốc](dt2-11-source/README.md) và [Answer QA No.24–29](dt2-11-source/qa-answers-2026-12-02.md). [API contract](../api/dt2-11-table-management.md) mô tả endpoint, payload, quyền, lỗi, phân trang, concurrency và cách tích hợp.

## Kết quả

| Yêu cầu | Kết quả triển khai / bằng chứng |
| --- | --- |
| Danh sách ID, State, On | code/Tốt-Lỗi/empty đọc DB, occupancy từ phiên OPEN/CHECKOUT; phân trang server |
| Thêm hợp lệ, thiếu/sai/trùng | Mã dạng TB001, tên tự tạo, QR UUID; 400 sai dữ liệu, 409 trùng cả mã đã ẩn; MySQL unique là hàng rào cuối |
| Chọn bàn, sửa trạng thái | Giữ FE Table’s Info; PATCH chỉ sửa status, version chống stale update; chặn phiên mở/checkout |
| Xóa đúng bàn, không mất lịch sử | ARCHIVED, giữ code/QR/FK/lịch sử; chặn phiên mở/checkout; không chọn bàn được FE chặn |
| Tìm ID/State và Show List Table | Tìm mã literal chuỗi con không phân biệt hoa/thường; nhãn trạng thái; xử lý rỗng/không tìm thấy, reset bộ lọc |
| Tích hợp hệ thống | Route ADMIN `#admin-tables`, link dashboard; bố cục FE cũ được giữ. QR DT2-4 và Sales DT2-6 cùng đọc cafe_tables; không tạo nguồn bàn riêng |
| QA xác nhận layout | Chưa có bằng chứng nghiệm thu layout riêng, không tự tick Jira hoặc coi browser test là QA approval |

Không sửa migration/DDL hoặc ghi DB hệ thống. Đã đọc schema bàn giao và đối chiếu ảnh; test trên MySQL 8.0.46 cổng loopback 13369, schema riêng `smart_cafe_dt2_11_20261202_test`, fixture gốc. Target triển khai/lineage vẫn do chủ DB xác định. Không tự thêm mở/reset phiên.

## Kiểm chứng

- Backend compile đạt.
- `backend/mvnw.cmd -o -B verify` với TEST_DB_URL trên schema trên: **519 tests, 0 failures, 0 errors, 1 skipped**, 5 phút 31 giây. Ca bỏ qua là MenuBrowserIntegrationTest do không có MENU_BROWSER_TEST; không phải skip MySQL DT2-11.
- Sau chỉnh sửa review cuối, `-Dtest=TableManagementMySqlTest,CustomerTableMySqlTest,SalesMySqlTest verify`: **27/27 đạt**, gồm 8 ca DT2-11; kiểm bearer thật, mất quyền, ADMIN/STAFF/CUSTOMER, CRUD/validation/search, occupancy OPEN/CHECKOUT, version và hai concurrent edits chỉ một thành công, xóa giữ phiên lịch sử, QR và Sales consumers. JAR cuối được đóng gói thành công.
- Frontend lint và production build đạt. `npm run test:ui -- tests/tables.spec.js tests/tables-integration.spec.js tests/menu-admin.spec.js`: **94/94 Playwright đạt**, desktop/mobile, cộng **33/33 unit tests**. Bản thử độc lập vẫn hoạt động; route menu dùng chung không hồi quy trong các ca đã chạy.
- Bổ sung ảnh bảng có dữ liệu và kiểm overflow: `npm run test:ui -- tests/tables-integration.spec.js`: **4/4 đạt**, 33 unit tests đạt. Đã xem ảnh production desktop/mobile trong test-results; UI tests dùng API fixtures, không đại diện browser→server→MySQL live. Backend integration dùng Spring MockMvc + MySQL thật.
- `git diff --check -- . ':(exclude).agents/skills/**'` đạt.
- Aikido scan đã gọi cho 8 file code liên quan qua local MCP nhưng **không có kết quả scan**: không đọc được token OS keychain trong sandbox, Opengrep/Checkov không tải được binary. Không thay cấu hình đăng nhập và không coi đây là security scan pass.
- Refresh Graphify đã chạy sau thay đổi nhưng catalog thất bại với `Graph references missing files: pdfjs-dist` (SQL AST cũng thiếu tree_sitter_sql). Dùng kiểm tra nguồn thực và diff; không tuyên bố index cũ là bằng chứng revision cuối. Graphify vẫn ở local exclude.

Lượt MySQL đầu thất bại do server/fixture chưa sẵn sàng; đã provision riêng rồi chạy lại đạt. Lượt Playwright trong sandbox không mở được browser; lượt ngoài sandbox ở trên đạt. Không thay test để bỏ qua các lỗi này.

## Review và bàn giao

Tự review tập trung quyền backend, không tin dữ liệu trạng thái phiên từ client, giữ lịch sử/mã khi archive, chống cập nhật cũ, thứ tự khóa, tìm kiếm parameterized, hủy response cũ và mutation không tự retry. Đã sửa tìm State không khớp thành danh sách rỗng, lỗi DB 503 không lộ SQL, timeout FE và giữ khả năng tải lại. Không còn finding chặn trong phạm vi tự review; đây không thay hai approval độc lập.

Skills đã đọc: cafe-requirements, cafe-spring-api, cafe-database tại `.agents/skills/<identifier>/SKILL.md`; vercel-react-best-practices tại `.agents/skills/react-best-practices/SKILL.md`, fixing-accessibility, cafe-quality, cafe-review tại `.agents/skills/<identifier>/SKILL.md`; aikido scan tại plugin cache `aikido/1.0.1/skills/scan/SKILL.md`. Tác động: ghi nguồn QA, bám DDL/transaction, giữ layout, kiểm hành vi/quyền và công bố đúng giới hạn kiểm chứng.

Trước nghiệm thu vận hành: QA xác nhận layout; chủ DB xác nhận target đúng verified DDL và kiểm browser live với Auth/API/DB thật; hoàn tất scan khi Aikido sẵn sàng và quy trình PR/review của repo. Publication FE và backend/tích hợp được tách riêng; chưa deploy hoặc cập nhật Jira Done.
