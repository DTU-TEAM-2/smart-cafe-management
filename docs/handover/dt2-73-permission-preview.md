# DT2-73 — minh họa trạng thái hạn chế theo quyền, 04/12/2026

Nguồn review: PR #30, hai review tổng kết ngày 04/12 trên HEAD `1ce3170` xác nhận lỗi draft và wrapper đã sửa, nhưng HOLD tiêu chí thể hiện hành động hạn chế theo quyền và xác nhận QA. Không có inline thread mới; hai thread cũ đã resolved. Task hiện tại yêu cầu sửa feedback, không yêu cầu approve/merge hoặc thay backend.

Đã đọc lại [Jira DT2-73](https://duymanhdnvn20092005.atlassian.net/browse/DT2-73): prototype cần luồng chính, lỗi/thiếu/rỗng, thao tác bị hạn chế theo quyền và ghi nhận QA. Jira vẫn Mentor Review, không có comment; không tự tick AC/Done.

## Nguồn quyết định quyền

Đọc lại [sheet QA No.28](https://docs.google.com/spreadsheets/d/1m2vnTOdGWivwqokRiJYOpWmY2u3G_o-U/edit?gid=1741591823#gid=1741591823) ngày 04/12/2026:

- Question: “Vấn đề: Chưa rõ quyền từng vai trò. Đề xuất: Chỉ ADMIN được xem màn quản lý và thêm/sửa/xóa; STAFF xem bàn qua màn bán hàng. Anh/chị xác nhận giúp?”
- Answer: “Ừm em”. Status: Answered. Answer date trống; nguồn không xác định người trả lời nên không tự gán danh tính hoặc ngày phê duyệt.

Đây là câu trả lời nghiệp vụ về quyền, không phải xác nhận nghiệm thu layout prototype. Các mục lịch sử ngày 17/11 về quyền chưa chốt được cập nhật bằng nguồn này; không tự thay quyết định phiên, payment, reset hay schema.

## Kết quả triển khai

Tại `/preview/tables`, mở disclosure **Xem trạng thái bị giới hạn theo quyền**. Hiển thị mẫu trạng thái “Không có quyền quản lý bàn”, lý do chỉ ADMIN quản lý và STAFF xem bàn ở bán hàng; ba nút Thêm/Sửa/Xóa bị disabled thực sự, không có handler và được mô tả lý do cho công nghệ hỗ trợ. Đây là mẫu giao diện riêng để QA kiểm tra, không phải chọn role hoặc một phiên đăng nhập giả. Kịch bản CRUD thử bên dưới vẫn giữ nguyên; mở/đóng disclosure không làm mất draft/selection.

Không thêm identity/auth/provider, token, API, browser storage, dữ liệu mẫu tự nạp hoặc RBAC production. Cả prototype và mẫu trạng thái chỉ có ở development. Không đưa backend/tích hợp của PR khác vào PR #30.

## Checklist bàn giao QA

- [x] Có minh họa trạng thái bị từ chối với lý do và ba hành động bị khóa theo QA No.28.
- [x] Giữ luồng CRUD/draft thử độc lập và không tự tạo quyền người dùng.
- [ ] QA xác nhận bố cục/copy của trạng thái hạn chế và toàn bộ prototype DT2-73.
- [ ] Hai reviewer độc lập approve revision cuối, gồm owner workflow theo CODEOWNERS vì PR vẫn có thay đổi CI từ vòng trước.

## Kiểm chứng và ảnh

Local: lint/build PASS; 33/33 unit tests và 20/20 Playwright desktop/mobile PASS, gồm Axe khi disclosure mở, bàn phím Enter mở/đóng, ba nút disabled không tác động dù gọi native click, giữ selection/editor và không API/storage. Regression CRUD/draft cũ vẫn đạt; 17/17 skills/Git Flow tests, registry và diff whitespace PASS. Production không hiển thị mẫu trạng thái hoặc module preview. agent-browser 0.45.0 đối chiếu UI local bằng session riêng, đã đóng sau kiểm tra.

Ảnh nguyên bản từ Playwright, dữ liệu người kiểm thử nhập trong React state; đã xem desktop/mobile, không có tràn ngang: [desktop](evidence/dt2-73-permissions/desktop.png), [mobile](evidence/dt2-73-permissions/mobile.png). Không phải ảnh người dùng đăng nhập hoặc kiểm chứng RBAC production.

Chưa chạy Maven/MySQL vì không đổi Java/API/schema. Aikido đã gọi trên ba file FE nhưng không có kết quả scan do token keychain/công cụ scan không sẵn sàng; không đổi cấu hình account. Graphify refresh worktree riêng vẫn lỗi external source `pdfjs-dist`; dùng source/diff thực, không coi index cũ là bằng chứng.

Không dùng kết quả UI fixture hoặc CI để thay QA approval, RBAC thật, MySQL hoặc nghiệm thu toàn DT2-11. CI revision mới và phản hồi được ghi trên PR; không approve/merge. Skills đọc/applied: `pr-feedback-fix` (personal), `cafe-requirements`, `vercel-react-best-practices`, `fixing-accessibility`, `cafe-quality`, `cafe-review` tại `.agents/skills/` (React identifier ở `react-best-practices/SKILL.md`); `agent-browser` tại personal skills. Chúng hướng dẫn truy nguồn QA, sửa UI giới hạn và kiểm chứng đúng phạm vi, không thay quyền phê duyệt.
