# DT2-11 — câu trả lời QA đọc ngày 02/12/2026

Nguồn: [sheet QA, No.24–29](https://docs.google.com/spreadsheets/d/1m2vnTOdGWivwqokRiJYOpWmY2u3G_o-U/edit?gid=1741591823#gid=1741591823). Đọc qua Google Drive trong phiên triển khai; đây là bản chép phạm vi DT2-11, không sửa bảng QA. Ô Answer đã có nội dung dù Status vẫn là `Not Yet Started`; Answer date để trống. Nguồn không xác định người trả lời, vì vậy không tự gán danh tính hoặc ngày phê duyệt.

| No. | Đề xuất được hỏi | Answer nguyên văn |
| --- | --- | --- |
| 24 | Nhập mã dạng TB001 và trạng thái; tên tự tạo “Bàn TB001”. | Ok em |
| 25 | Tốt/Lỗi là hoạt động/ngừng phục vụ; Trống tính theo phiên và chỉ hiển thị. | Ừm đúng rồi em |
| 26 | Chỉ sửa trạng thái, giữ nguyên mã; không sửa khi còn phiên mở/đang thanh toán. | Ok em |
| 27 | Ẩn bàn, giữ lịch sử, không dùng lại mã; từ chối xóa khi còn phiên mở/đang thanh toán. | Ẩn là được em (*xóa mềm) |
| 28 | Chỉ ADMIN xem màn quản lý và thêm/sửa/xóa; STAFF xem bàn qua màn bán hàng. | Ừm em |
| 29 | Tìm mã theo chuỗi con, không phân biệt hoa/thường; tìm trạng thái theo Tốt/Lỗi. | Ok em |

Ánh xạ vào DDL đã bàn giao: ID hiển thị → `cafe_tables.code`; Tốt → ACTIVE, Lỗi → OUT_OF_SERVICE; xóa mềm → ARCHIVED; Trống khi không có `table_sessions.status IN ('OPEN','CHECKOUT')`. `name` do server tạo, `table_number` để NULL theo DDL, không suy ra số bàn từ mã. QR là UUID ngẫu nhiên do server tạo theo contract DT2-4 hiện có; không mở phiên/cấp token khách trong chức năng này.

Quyết định mới về hai nhãn Tốt/Lỗi thay cách diễn giải State trong QA No.9 cũ cho phạm vi DT2-11. Không mở rộng giá trị CHECK trong DDL. Chưa có câu trả lời riêng xác nhận layout/prototype đã nghiệm thu; không tự tick AC đó trên Jira.
