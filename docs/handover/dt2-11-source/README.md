# Nguồn yêu cầu chức năng 11

Đọc ngày 30/11/2026 từ file người dùng cung cấp tại Downloads/docs. Bản Word giữ nguyên byte, SHA-256 `744f2364c453245036ec876055e51c927bb86cf49bf5daef2a5e850875097e0f`. `requirements.txt` trích các paragraph theo thứ tự OOXML; bảng cần đối chiếu bản Word. `table-screen.png` lấy nguyên ảnh nhúng, đã xem trực tiếp.

Jira DT2-11 và DT2-74/75 được đọc lại cùng ngày; yêu cầu CRUD/tìm ID/State, quản lý quyền tại server, MySQL test riêng và tích hợp DT2-4/6/8. Task cha chưa có comment QA; các AC vẫn chưa tick tại thời điểm đọc.

## Cập nhật 02/12/2026

Đã có [câu trả lời QA No.24–29](qa-answers-2026-12-02.md); các câu hỏi/giới hạn chưa có câu trả lời bên dưới là snapshot ngày 30/11. Backend và tích hợp mới theo [API contract](../../api/dt2-11-table-management.md). Chưa có xác nhận riêng nghiệm thu layout trên Jira.

## Kết quả đối chiếu

- Thêm yêu cầu hai trường bắt buộc, nhưng phần chữ chưa định danh đầy đủ hai trường/định dạng. ID trùng: `The ID has existed!`; sai/thiếu dữ liệu: `Some of fields are invalid!`.
- Edit chỉ được thay trạng thái của bàn được chọn. Chưa chọn Edit/Remove: `No table is chosen!`.
- Tìm theo ID hoặc State. Trống từ khóa: `Please enter a keyword!`; không có kết quả: `Not found!`; Show List Table khôi phục danh sách đầy đủ.
- Phần chữ dùng `TABLE.table_id/state/on`. Ảnh có số bàn TB001–TB010, State Tốt/Lỗi, cột Trống dạng công tắc. Không đủ bằng chứng để coi công tắc này cho phép mở/đóng phiên hoặc chỉ là thông tin dẫn xuất.
- DDL verified đã có `cafe_tables.id/code/table_number/name/status/qr_public_id/version`, khác tên trường SRS cũ. Không thêm bảng TABLE/state/on để khớp SRS. Chưa quyết định trường name bắt buộc trong DDL sẽ được nhập hay tạo theo quy tắc nào khi SRS chỉ yêu cầu hai trường.

Yêu cầu hiện tại là backend và tích hợp, giữ FE hiện có. Không dùng việc có backend để tự tick tiêu chí layout được QA xác nhận hoặc toàn bộ UI đã nối API. Các quyết định còn thiếu được theo dõi trong open questions; chưa được người dùng/QA trả lời tại thời điểm tạo tài liệu này.
