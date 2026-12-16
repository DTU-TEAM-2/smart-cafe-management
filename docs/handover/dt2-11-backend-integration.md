# DT2-11 — backend và tích hợp, 02/12/2026

## Đồng bộ develop và xử lý conflict — 05/12/2026

Merge `develop@2d87ad8` vào PR #36 từ head49c0198, giữ các thay đổi News #34 và Staff #37 đã merge. Conflict duy nhất ở HomeShell: hai phía cùng tách dialog rời trang để render ở early return. Dùng chung navigationDialog cho quản lý bàn, nhân viên và SiteLayout; bỏ định nghĩa leaveDialog trùng, giữ table busy/draft/unknown guard và toàn bộ route/identity recheck của Staff. Không sửa API/schema hoặc ghi đè các file cấu hình local.

Kiểm chứng trên cây merge: frontend lint/build đạt;95/95 unit và182/182 Playwright desktop/mobile đạt (tables-feedback, tables-integration, staff-admin, account-ui, home-news-shell),17/17 governance/Git Flow đạt; diff whitespace đạt. Browser dùng HTTP fixtures, không phải live E2E. Không chạy lại Maven local vì phần tự giải quyết conflict chỉ là routing/dialog FE; mã backend từ develop giữ nguyên, CI kiểm lại toàn bộ revision mới. Aikido đã thử nhưng không đọc được keychain; Graphify refresh vẫn lỗi catalog pdfjs-dist, đã đối chiếu source thực. Skills: git-sync-handoff tại C:/Users/user/.codex/skills/git-sync-handoff/SKILL.md, cafe-quality/cafe-review tại .agents/skills/<identifier>/SKILL.md. Không approve/merge PR.

## Sửa feedback và chuyển base develop — 04/12/2026

Theo yêu cầu mới, PR #36 đã target develop. [Bản sửa bốn finding, các biến thể liên quan và kiểm chứng develop](dt2-11-pr36-review-fixes.md) là cập nhật mới nhất; các đoạn về base FE tạm bên dưới là lịch sử trước retarget. FE #30 đã được maintainer merge vào develop@fe44122 trong lúc xử lý; nhánh backend đã đồng bộ ancestry và kiểm lại diff, không còn phần FE dependency trong diff target. Không rewrite hoặc merge PR thay người có quyền.

## Đồng bộ conflict, đối chiếu yêu cầu và rà lỗi — 04/12/2026

Đọc lại Jira DT2-11 và DT2-73/74/75/76/77 trực tiếp ngày 04/12; đối chiếu Word/requirements.txt/ảnh trong `dt2-11-source`, QA No.24–29 đã lưu và API contract. Không phát hiện quy tắc nghiệp vụ mới thay QA đã ghi nhận. Các AC trên Jira vẫn chưa tick; việc mở review không thay nghiệm thu của QA.

Merge nhánh FE `5290f92` vào backend bằng `5ef79bc`, giữ lịch sử hai PR. Conflict ở component dùng chung và open questions: giữ API/busy/abort phía backend, dirty guard/dialog và mẫu quyền của FE (mẫu quyền chỉ ở development preview), cùng cả hai phần ghi nhận QA. Diff so với nhánh FE chỉ còn backend/tích hợp, không đưa cấu hình agent local vào commit.

| Yêu cầu / rủi ro | Bằng chứng đối chiếu và kiểm tra |
| --- | --- |
| ID/State/On; thêm bắt buộc, mã trùng | QA24/25, API create/list/get; mã TB001, tên server tạo, occupancy từ OPEN/CHECKOUT; MySQL test tạo/validation/unique kể cả ARCHIVED |
| Chọn/sửa đúng bàn, giữ mã và tên | QA26; PATCH chỉ status, expectedVersion; malformed body/version/ID không tồn tại không đổi bàn đã lưu |
| Xóa mềm, phiên hiện hành, lịch sử | QA27; ARCHIVED giữ mã/FK; chặn OPEN/CHECKOUT; test phiên vừa commit khi edit, hai edit chỉ một thắng; Sales/QR dùng cùng bảng |
| Quyền | QA28; server ADMIN, cookie không xác thực; bearer kiểm quyền hiện hành; token STAFF hợp lệ bị chặn DELETE; browser STAFF không đọc API quản lý |
| Tìm ID/State, Show List, lỗi | QA29, SRS; literal substring, case-insensitive, keyword trống và kết quả rỗng; thông báo SRS giữ nguyên phần tiếng Anh kèm hướng dẫn Việt |
| Loading/error/retry, draft, response trễ | GET abort theo effect, mutation signal gắn với request; dirty guard giữ/loại draft có xác nhận; không tự nâng version của draft sau409; không gửi lại mutation chưa rõ kết quả |
| Layout/luồng live hoàn chỉnh | Bố cục FE giữ nguyên; browser kiểm API fixtures; backend MockMvc + MySQL thật. QA layout và browser→Auth/API/MySQL live vẫn chưa nghiệm thu |

Lỗi đã tái hiện: sau409, tự đọc lại danh sách nâng version từ0 lên1 trong khi editor giữ draft cũ; test ghi nhận request tiếp dùng version1. Sửa ở `23714aa`: không refresh ngầm sau lỗi ghi xác định, giữ version0 đến khi người dùng xác nhận bỏ draft và reload. Test hiện assert hai request vẫn dùng [0,0]. Khi POST mất phản hồi, UI trước đây vẫn cho gửi lại; nay khóa ghi và yêu cầu đọc lại, test chỉ có một POST. Đóng dialog bằng Escape trong lúc DELETE bận được chặn; kết quả DELETE chưa rõ không cho xác nhận lần hai, vẫn cho hủy và reload.

Rà thêm response201: null làm reset editor trước khi báo lỗi, sai mã làm lọc nhầm bàn. Cả hai đã được tái hiện bằng test fail trước sửa; nay kiểm mã phản hồi trước mọi reset, giữ draft và yêu cầu reload khi chưa rõ kết quả.

Kiểm chứng trên checkout backend đã merge FE:

- `backend/mvnw.cmd -o -B verify`, TEST_DB_URL trỏ MySQL8.0.46 loopback13369/schema riêng `smart_cafe_pr36_20261204_test`, TEST_DB_USERNAME tường minh: **521 tests, 0 failures/errors, 1 skipped**, 3 phút20 giây. Gồm **10/10 TableManagementMySqlTest**; skip MenuBrowserIntegrationTest vì chưa bật MENU_BROWSER_TEST. Lượt đầu thiếu TEST_DB_USERNAME nên lỗi cấu hình kết nối, không dùng làm bằng chứng lỗi sản phẩm. Đã provision schema test từ fixture được đối chiếu và đọc SHOW CREATE bàn/phiên; không đổi DDL hoặc DB hệ thống.
- Frontend lint/build đạt; **33/33 unit tests**. Bộ tables + tables-integration + menu-admin đạt **118/118** trước chỉnh thông báo SRS cuối; sau chỉnh thông báo và kiểm response đã chạy lại toàn bộ hai suite bàn: **46/46** desktop/mobile Chromium đạt (28 preview,18 integration), gồm thông báo bắt buộc,409/reload guard, POST mất phản hồi/null/sai mã, DELETE busy/503/keyboard và retry GET503. Browser dùng fixtures, không trình bày như live E2E/Safari.
- Registry/inventory và **17/17 skills/Git Flow tests** đạt; diff whitespace đạt. Git Flow tests không chứng minh base review tạm là đích merge hợp lệ.
- Aikido scan các file code sửa đã thử nhưng MCP không đọc được token keychain/tải scanner, không có security scan pass. Graphify refresh trong checkout riêng vẫn lỗi catalog `pdfjs-dist`; đã đọc source/diff thực tế.

Skills theo phase: `cafe-requirements`, `cafe-spring-api`, `cafe-quality`; UI `vercel-react-best-practices` (`.agents/skills/react-best-practices/SKILL.md`), `fixing-accessibility` và `async-lifecycle-check` (`C:/Users/user/.codex/skills/async-lifecycle-check/SKILL.md`); self-review `cafe-review`, handoff `git-sync-handoff` (`C:/Users/user/.codex/skills/git-sync-handoff/SKILL.md`). Các skill cafe/accessibility tại `.agents/skills/<identifier>/SKILL.md`. Không thay review độc lập hoặc tick Jira.

Người dùng yêu cầu chuyển Draft → Ready for review. PR vẫn phụ thuộc FE #30 và dùng base FE tạm để review riêng backend. Trước merge cần FE vào develop, chuyển base develop, kiểm lại diff/CI và đủ hai approval; không merge vào nhánh FE hoặc nới validator để làm xanh base tạm.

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
