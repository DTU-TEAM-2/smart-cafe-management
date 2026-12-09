# DT2-11 — sửa feedback PR #36, 04/12/2026

## Xử lý comment

Nguồn: bốn inline finding của NV-DuyManh trong review6182505430 trên `190a82c`; [PR #36](https://github.com/DTU-TEAM-2/smart-cafe-management/pull/36). Đã đối chiếu source/caller hiện hành; không suy ra backend production thực sự trả response sai từ các test phòng vệ.

| Finding | Thay đổi và bằng chứng |
| --- | --- |
| Response sai status/đối tượng/version | `tableApi.js` kiểm GET/PATCH200, POST201, DELETE204; record/page/count/unique ID/code, state/status, ID/version/range. POST khớp code/name/state/version0; PATCH khớp ID/code/name/state và version+1. Reject trước reset draft; invalid read ẩn dữ liệu, invalid write vào trạng thái chưa rõ. Unit có null/wrong ID/state/version/status, malformed list và positive BIGINT PATCH |
| 401/403 và token rotation | `TableManagementPage` dùng AuthContext captureSession/isCurrentSession/expireSession; 401 chỉ expire snapshot hiện hành; 403 chặn dữ liệu, recheck identity/quyền, không lặp khi vẫn ADMIN. Workspace bỏ dữ liệu/editor cũ. Browser kiểm cả GET/POST/PATCH/DELETE, hai status, response trễ sau đổi token |
| Rời route và ghi chưa rõ | Guard bàn nối HomeShell bên cạnh guard profile/news; dialog render ở early return quản lý. Back/hash/home và beforeunload bảo vệ draft. Không cho rời route nội bộ lúc đang ghi; sau quyết định rời, mount lại bắt buộc GET thành công trước ghi. Preview tiếp tục độc lập, không gọi AuthContext. Browser kiểm Back/hash, hủy/đồng ý reload và POST/PATCH/DELETE chậm |
| BIGINT lossless | Giữ wire JSON integer của Java long, dùng dependency lossless-json đã có để giữ decimal canonical trong bộ nhớ và phát lại raw numeric token; DELETE query nguyên vẹn. Server reject kiểu/range sai, không truncate float. Unit quanh2^53 và signed-long max; MySQL/MockMvc kiểm9007199254740993→9007199254740994→9007199254740995 qua GET/PATCH/DELETE |

Rà thêm các nhánh cùng nguyên nhân: 403 khi đang chờ xác nhận điều hướng làm URL/screen lệch nhau, đã tái hiện hai test fail rồi restore hash trước khi hủy guard; Show List Table đang ở bộ lọc mặc định không GET lại nên thiếu bàn mới, đã tái hiện test fail rồi ép refresh chỉ ở live mode. Không đổi layout, dependency, schema, quyền mở/reset phiên hay dữ liệu lịch sử.

## Kiểm tra khi PR vào develop

Đổi base theo yêu cầu trực tiếp của người dùng sang develop. Khi bắt đầu, target là `6e1ac528`, chưa có FE #30; trước push đã fetch thấy develop tiến tới `fe44122` (merge #30, giữ ancestry5290f92). Đã merge target mới nhất vào backend, không conflict, không force-push và không đổi cây mã nguồn ứng dụng so với bản vừa kiểm. Diff so develop giờ chỉ còn backend/tích hợp và các bản sửa feedback, không còn phần FE/wrapper/CI đã merge. Hai approval mới và required checks trên head cuối vẫn là điều kiện trước merge.

- Backend `mvnw.cmd -o -B verify`: **522 tests, 0 failures/errors, 1 skipped**, 3 phút22 giây; **11/11 TableManagementMySqlTest** đạt. MySQL8.0.46 loopback13369, schema riêng `smart_cafe_pr36_feedback_20261204_test` provision từ fixture đã đối chiếu. Skip MenuBrowserIntegrationTest vì chưa bật MENU_BROWSER_TEST. Instance test đã dừng sau kiểm chứng; không đổi DB hệ thống.
- Frontend lint/build và **80/80 unit tests** đạt. Full UI trước hai sửa nhỏ cuối về403/restore hash và refresh Show All: **667 pass, 5 skipped, 0 failures**, 7,5 phút. Năm skip là ma trận viewport/resize chỉ dành cho desktop trong home.spec.js, không phải ca bàn hoặc auth bị bỏ qua. Ảnh DT2-4 tự sinh bởi suite được phục hồi để không đưa vào diff.
- Bộ ba suite bàn cuối sau hai sửa nhỏ: **96/96 đạt** (28 preview,18 integration,50 feedback lifecycle), gồm hai nhánh403/pending navigation đã fail trước sửa và Show All refresh đã fail trước sửa. Browser dùng API fixtures, không phải browser→Auth/API/MySQL live hoặc Safari thật.
- Maven wrapper fixture:4 nhóm×wget/curl=8 tình huống đạt; registry/inventory và **17/17 governance/Git Flow tests** đạt, source feature→develop hợp lệ; diff whitespace đạt. Không coi validator là chứng minh branch origin hoặc approval.
- CI của `190a82c` sau retarget develop đã có CI/PR metadata/DT2-4 Postman success. Phải kiểm CI revision mới sau push; không dùng kết quả head cũ làm bằng chứng head mới xanh.
- Aikido đã thử scan các file sửa nhưng không đọc được token keychain/tải scanner, không có security scan pass. Graphify refresh vẫn lỗi catalog `pdfjs-dist`; đã đọc source/diff thực, không dùng index cũ làm bằng chứng.

## Bàn giao

Các thread được giữ để reviewer tác giả xác nhận theo quy tắc repository; việc sửa code không tự thay một approval độc lập hoặc nghiệm thu QA. QA layout và browser live E2E vẫn còn chờ. Không merge/deploy hoặc tự tick Done/Jira trong lượt này.

Skills: `pr-feedback-fix`, `git-sync-handoff`, `async-lifecycle-check` tại `C:/Users/user/.codex/skills/<identifier>/SKILL.md`; `cafe-spring-api`, `cafe-quality`, `cafe-review` tại `.agents/skills/<identifier>/SKILL.md`; React tại `.agents/skills/react-best-practices/SKILL.md`. Hướng xử lý giữ contract/schema, session generation, guard dùng chung và kiểm chứng theo rủi ro.
