# DT2-11 — bản thử giao diện quản lý bàn

## Rà biến thể lỗi và kiểm thử lại — 04/12/2026

Rà trên FE PR #30 từ `682ff58`: các đường thay editor/selection, reset filter/page, Save thất bại và chuỗi hai dialog bỏ draft → xóa. Chưa tái hiện thêm lỗi runtime trong phạm vi này; bổ sung bốn kịch bản regression (chạy cả desktop/mobile), không sửa component hoặc backend:

- ID trùng kể cả dòng bị bộ lọc ẩn; validation thất bại vẫn giữ draft và dirty guard; sửa hợp lệ rồi lưu không hỏi bỏ draft nữa.
- Hủy bỏ draft giữ nguyên form; xác nhận bỏ draft rồi hủy xóa khôi phục bản đã lưu; lần sửa tiếp theo vẫn được bảo vệ.
- Tìm kiếm rỗng, chọn lại bàn, focus Edit, đổi tiêu chí và mở/đóng mẫu quyền không làm mất draft hoặc đổi dữ liệu đã lưu.
- Xóa dòng cuối trang 2 của danh sách lọc đưa về trang hợp lệ; Show List Table giữ các bàn ngoài bộ lọc và chỉ mất đúng bàn đã xác nhận xóa.

Kết quả: frontend lint đạt; 33/33 unit tests và 28/28 Playwright đạt (1,3 phút, production build qua webServer); Maven Wrapper 4 nhóm × 2 downloader wget/curl đạt (32,7 giây); registry check và 17/17 skills/Git Flow tests đạt; `git diff --check` đạt. Kiểm chứng chỉ áp dụng cho prototype React state, ranh giới dev/production và wrapper HTTP fixture, không chứng minh API/DB hoặc phân quyền thật. Aikido scan file test đã thử nhưng không có kết quả vì MCP không đọc được token keychain và không tải được scanner. Graphify catalog vẫn lỗi external source `pdfjs-dist`; đã đối chiếu source thực tế thay vì dùng index cũ.

## Bổ sung trạng thái quyền theo re-review — 04/12/2026

Hai review mới tại HEAD `1ce3170` xác nhận các lỗi draft/wrapper đã sửa và CI 19/19 job đạt, không nêu blocker code mới. Phần còn thiếu là trạng thái thao tác bị hạn chế và xác nhận QA theo DT2-73. Đã đối chiếu Jira và QA No.28, bổ sung disclosure mẫu UI với ba nút Thêm/Sửa/Xóa disabled, lý do ADMIN/STAFF và ghi rõ đây là minh họa thiết kế, không xác định người đang đăng nhập. Không thêm role selector, auth/API/backend hoặc lưu trữ dữ liệu. Mở/đóng mẫu không reset form/draft.

Xem [nguồn QA và checklist nghiệm thu còn mở](dt2-73-permission-preview.md). Không tự tick Jira/Done hay resolve review tổng kết như một inline thread. Skills: `pr-feedback-fix` (personal), `cafe-requirements`, `vercel-react-best-practices`, `fixing-accessibility`, `cafe-quality` tại `.agents/skills/`; self-review dùng `cafe-review`, không thay hai approval độc lập.

## Xử lý feedback PR #30 — 03/12/2026

Nguồn: review của NV-DuyManh tại HEAD `ac29987`, thread `PRRT_kwDOVkpoZs6-hK0O` (mất draft) và `PRRT_kwDOVkpoZs6-hK0V` (test-gap Maven Wrapper/CI), cùng review tổng kết về test sửa bàn trang 2/filtered list và mô tả phạm vi. Task hiện tại cho phép sửa, push, phản hồi và resolve thread đã xử lý; không approve hoặc merge.

- Nguyên nhân UI: các thao tác đổi selection/filter/page unmount TableEditor có local state mà không hỏi người dùng. Thêm dirty guard dùng chung cho đổi bàn, tìm kiếm hợp lệ, Show List Table, hai chiều phân trang, Thêm, Xóa, Hủy editor và link về trang chủ. Cancel/Escape giữ form, selection/page và nội dung; chỉ xác nhận mới bỏ draft rồi thực hiện thao tác. Chọn lại cùng bàn/Thêm khi form mới đang mở không bỏ draft. Save thành công hoặc sửa giá trị về đúng bản gốc không còn dirty. Không thêm API, storage hoặc persistence.
- Rà tất cả đường resetSelection/setSelectedKey/setAdding/setPage trong component; reset sau Save/Xóa đã xác nhận là chủ đích. Dùng chung dialog focus/keyboard cho Remove và bỏ draft. Thêm test draft edit/add, cancel/accept, Tab/Shift+Tab/Escape, thao tác hai chiều phân trang, sửa bàn thực sự ở trang 2 và filtered list, saved edit không hỏi lại.
- Maven Wrapper giữ nguyên mã production của `ac29987`: runner mở rộng 4 nhóm test sang cả wget và curl (8 tình huống), che riêng capability wget để ép nhánh curl, dùng downloader thật và assert nhánh đã chọn. Cả hai được kiểm recovery sau hai 503, dừng sau ba lỗi, checksum sai không chạy Maven, Maven exit 7 giữ nguyên và chỉ chạy một lần. Test cache/HTTP fixture riêng không gọi DB.
- Job Governance thêm Python 3.12 và bước `python3 scripts/maven-wrapper-download.test.py -v`, không thay trigger/required checks/checksum hoặc cơ chế retry. Đây là thay đổi workflow thuộc CODEOWNERS; cần NV-DuyManh hoặc haitan2408 khác tác giả trong hai approval trước merge. Không coi sửa workflow là đã được owner duyệt.

Kiểm chứng local: frontend lint/build đạt; 33 unit tests đạt; 18/18 Playwright desktop/mobile đạt (50 giây, gồm Axe dialog mới); sau khi giữ hành vi Ctrl/Meta-click link về trang chủ đã chạy lại nhóm dirty guard bị ảnh hưởng. 4 nhóm wrapper × 2 downloader đạt (37 giây); registry/inventory và 17 skills/Git Flow tests đạt; YAML parse kiểm có bước test trong Governance; diff whitespace đạt. Production build không có module preview bàn. Kiểm browser trực tiếp bằng agent-browser 0.45.0 trên session local riêng xác nhận Cancel giữ ID/State và Accept bỏ draft; [ảnh dialog](evidence/dt2-11-pr30-review/dirty-draft-dialog.png) đã xem. Lượt wrapper đầu dùng Git Bash với wget MSYS không tương thích đường `/tmp` thất bại; dùng lại shell MSYS sẵn có để chạy đúng binary, không sửa wrapper hoặc bỏ assertion.

Chưa chạy lại Maven/API/MySQL vì không đổi Java/API/schema; wrapper chỉ kiểm bootstrap bằng HTTP fixture. Không có kết quả scan Aikido: local MCP không truy cập được token keychain và không tải được binary Opengrep/Checkov; không đổi account/config để vượt lỗi. Graphify worktree riêng được refresh bằng environment hiện có nhưng catalog vẫn lỗi external source `pdfjs-dist`; không dùng index cũ làm bằng chứng revision cuối.

Phạm vi vẫn là FE prototype cùng sửa bootstrap/test CI đã có trong PR. Không đưa backend/tích hợp từ PR khác vào bản sửa. Các nhận xét tổng kết về xác nhận layout/quyền/QA không có trạng thái resolve và không tự biến thành nghiệm thu; owner/QA vẫn cần chốt phạm vi đó. Không dùng UI fixture làm bằng chứng RBAC hoặc dữ liệu thật.

Skills: pr-feedback-fix (`C:/Users/user/.codex/skills/pr-feedback-fix/SKILL.md`); vercel-react-best-practices (`.agents/skills/react-best-practices/SKILL.md`), fixing-accessibility, cafe-quality, cafe-review (`.agents/skills/<identifier>/SKILL.md`); agent-browser (`C:/Users/user/.codex/skills/agent-browser/SKILL.md`). Áp dụng xác minh feedback, tìm biến thể cùng nguyên nhân, sửa có kiểm chứng và giữ cấu hình local ngoài commit. Self-review không thay reviewer độc lập.

## Sửa bootstrap CI — 02/12/2026

CI run `46823413182`, job `143262581749` (Maven application) dừng trước khi chạy Maven/test vì `wget` không tải được Maven 3.10.0 từ Maven Central. Không có lỗi assertion hoặc compile trong log này; run `46822070254` trên cùng HEAD đã đạt trước đó.

POSIX wrapper giữ bản quyền Apache và thêm tối đa 3 lần tải với khoảng chờ 2 giây, giới hạn thời gian wget/curl. Chỉ retry tải distribution, không retry Maven/test; checksum và trạng thái lỗi cuối vẫn được giữ. Không đổi phiên bản Maven, API, database hoặc phạm vi FE.

Kiểm chứng: `python scripts/maven-wrapper-download.test.py` đạt 4/4 với HTTP fixture localhost và cache riêng (phục hồi 503, dừng sau 3 lỗi, chặn sai checksum, trả nguyên exit code Maven mà không retry). `sh -n backend/mvnw`, bootstrap thật `sh backend/mvnw --version` (Maven 3.10.0/Java 21) và `git diff --check` đạt. Không chạy lại API/MySQL local vì không đổi mã ứng dụng/schema; CI commit mới phải kiểm toàn bộ suite. Aikido không có công cụ scan trong phiên, không tuyên bố scan pass. Skills: `root-cause-debugging`, `git-sync-handoff` (personal skills), `cafe-quality`, `cafe-review` (`.agents/skills/`).

## Chuẩn bị PR — 27/11/2026

Người dùng yêu cầu tạo PR cho phần này, thay giới hạn không push/PR trước đó. Đã merge `origin/develop@4f65894` vào nhánh task, giữ luồng AuthProvider/useAuth mới và các mục tài liệu của develop. Diff với develop chỉ gồm 7 file DT2-11; cấu hình review local và Graphify không nằm trong commit/PR. Không merge PR hoặc triển khai.

Kiểm chứng trên nền đã đồng bộ: frontend lint đạt; production build đạt qua Playwright webServer; 5/5 unit tests và 12/12 Playwright desktop/mobile đạt (38,0 giây). `git diff origin/develop...HEAD --check` đạt. Registry/routing local kiểm tra đạt (18 skills/17 routes, 10 tests), có chứa preference local không được publish; CI kiểm cây Git riêng. Không chạy backend/MySQL vì diff không đổi backend/API/schema. Skills phase này: `cafe-quality` và `cafe-review` tại `.agents/skills/`; self-review không thay hai reviewer độc lập. Phạm vi vẫn là preview UI, chưa nghiệm thu toàn bộ DT2-11 và chưa chốt các câu hỏi QA.

Ngày: 17/11/2026. Nguồn: [DT2-11](https://duymanhdnvn20092005.atlassian.net/browse/DT2-11), DT2-73/74/75; yêu cầu trực tiếp làm code thử trên nhánh riêng, không push/tạo PR, sau đó chọn giao diện độc lập và lưu câu hỏi. Nhánh local: `feature/dt2-11_table-management`, từ `origin/develop@ffa4d95`. Chưa nghiệm thu nghiệp vụ, chưa thay đổi Jira hay schema.

## Mở bản thử

Trong `frontend`, chạy `npm run dev -- --host 127.0.0.1` và mở `/preview/tables` theo địa chỉ Vite in ra. Trang chỉ được nạp ở development; production build không chứa module preview. Không thêm đường dẫn vào dashboard sản phẩm.

Danh sách ban đầu rỗng. Chọn **Thêm bàn**, nhập ID và State tùy ý, lưu; chọn bàn để nạp Table’s Info, sửa State hoặc xác nhận xóa. ID giữ nguyên khi sửa trong bản thử. Edit/Remove khi chưa chọn báo “No table is chosen”. Tìm kiếm ID/State, báo thiếu từ khóa/không có kết quả, Show List Table và phân trang 10 dòng. Các form có nhãn, lỗi gắn với trường nhập; dialog hỗ trợ Escape, giữ focus trong modal và trả focus khi đóng.

## Giới hạn và dữ liệu

- Dữ liệu chỉ trong React state, mất khi reload hoặc rời trang. Không fetch, browser storage, seed, auth giả hoặc kết nối DB.
- ID/State là nhãn chuỗi của prototype, không tự ánh xạ sang PK/mã/số bàn hoặc enum DB. On chỉ ghi “Chưa chốt”, không có thao tác phiên.
- Validation bắt buộc/ID trùng không phân biệt hoa thường và tìm chuỗi con không phân biệt hoa thường là hành vi thử UI, cần QA xác nhận trước khi thành contract.
- Xóa chỉ bỏ dòng trong bộ nhớ; chưa quyết định hard delete/archive hoặc an toàn phiên/hóa đơn. Không trình bày kết quả UI như bằng chứng persistence, phân quyền, MySQL hay tích hợp DT2-4/6/8.
- SRS/Project Plan gốc chưa truy cập được từ các liên kết Jira; chưa có bản versioned đầy đủ trong handover. Không suy ra đã được mentor duyệt từ trạng thái Mentor Review.

Các câu hỏi, khác biệt giữa snapshot legacy và DDL verified đã lưu trong [open questions](../product/open-questions.md#dt2-11--id-stateon-và-xóa-bàn-17112026). DDL verified đã có trong repo và hỗ trợ implementation/rehearsal; snapshot legacy thuộc môi trường khác. Người dùng chọn UI độc lập, chưa xác nhận ánh xạ nghiệp vụ hoặc môi trường tích hợp DT2-11. Không viết backend persistence hoặc chuyển lineage trong bản thử này.

## Kiểm chứng

Các lệnh cần chạy cho bản thử:

```powershell
cd frontend
npm run lint
npm run build
npm run test:ui -- tests/tables.spec.js
```

Kết quả trên working tree từ base `ffa4d95`, ngày 17/11/2026:

- `npm run lint`: đạt, không có warning.
- `npm run build`: đạt. Kiểm chuỗi/module preview trong `frontend/dist` không thấy module bàn; test production xác nhận không hiển thị preview.
- `npm run test:ui -- tests/tables.spec.js`: **12/12 đạt** (desktop Chromium và mobile giả lập iPhone 13 bằng Chromium), 35,3 giây. Lần đầu trong sandbox kẹt ở web server; đã dừng và chạy ngoài sandbox. Lượt browser đầu phát hiện focus vòng Tab ở dialog và locator chọn tiêu chí tìm kiếm; đã sửa và chạy lại đủ 12 ca.
- Axe: không có violation trong các trạng thái được kiểm (form có dữ liệu dài và dialog), không thay thế kiểm tra WCAG toàn diện. Đã xem ảnh desktop/mobile tại `frontend/test-results/tables-searches-ID-State-h-b0bf8-keyword-and-Show-List-Table-{desktop,mobile}/tables-overview.png`; không có tràn ngang trong ca dữ liệu dài. Ảnh/test-results được Git ignore.
- `node scripts/skills.mjs check`: đạt (17 skills, 16 routes, 169 inherited files).
- `git diff --check -- . ':(exclude).agents/skills/**'`: đạt.
- Aikido MCP không khả dụng trong phiên; không có kết quả scan bảo mật. Đã tự review luồng dữ liệu/React escaping, ranh giới development và việc không truy cập API/storage; không coi self-review là approval độc lập.

Playwright kiểm các luồng UI thực trong browser, dữ liệu nhập thử, không gọi API/không ghi storage, reload rỗng, không đưa preview vào production, focus/keyboard, accessibility và layout mobile. Đây không phải kiểm thử API/DB, xác thực, trình duyệt Safari thật hoặc nghiệm thu nghiệp vụ. Không chạy Maven/MySQL vì không đổi backend/persistence. Không push, tạo PR hay thực hiện release.

Skills đã đọc và áp dụng: `cafe-requirements` (ghi câu hỏi và giới hạn nguồn), `cafe-database` (giữ persistence khi DDL lệch), `ui-ux-pro-max` (controlled form và focus từ truy vấn React), `vercel-react-best-practices` (lazy import dev-only và state dẫn xuất), `fixing-accessibility` (native controls/dialog và lỗi form), `cafe-quality`/`cafe-review` (verification/review theo phạm vi). Tất cả tại `.agents/skills/<folder>/SKILL.md`; React dùng folder `react-best-practices`.
