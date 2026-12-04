# PR #24 · Minh chứng Customer trên ứng dụng chạy thật

- PR gốc: [#24 / DT2-4](https://github.com/DTU-TEAM-2/smart-cafe-management/pull/24)
- Baseline: head `585dd68` + develop `d69266e`, cùng bản sửa ở commit chứa thư mục này.
- Nguồn UI: Figma [thực đơn 3:7](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=3-7), [giỏ 3:35](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=3-35), [thành công 3:91](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=3-91). Thẻ món trên mobile dùng ảnh bên trái và nút vàng Thêm +; giữ bộ lọc, phân trang và điều hướng hiện hành. Danh sách món thật dùng một cột ở 390 px để giữ tên dài và vùng bấm; không sao chép cụm gợi ý hai cột, hero hoặc thanh hệ điều hành của bản mô phỏng. Đây là đối chiếu theo thành phần, không phải đối chiếu từng pixel.
- Điều kiện chụp: Chromium chạy React/Vite qua API Spring Boot thật, MySQL 8.0.44 riêng (`*_test`), dữ liệu tổng hợp theo DDL/fixture của repo; ảnh sản phẩm từ tài sản có sẵn trong dự án. Phiên kiểm thử được tạo ở MySQL và chuyển vào UI qua `saveCustomerSession`; không chặn/thay API, không ảnh dựng, không dữ liệu vận hành. Không tuyên bố đã nghiệm thu cấp phiên từ QR hoặc Firebase thật.

| Ảnh | Nội dung |
| --- | --- |
| [01-menu-1440.png](01-menu-1440.png) | Thực đơn 1440 × 1000 |
| [02-menu-390.png](02-menu-390.png) | Thực đơn 390 × 850, bố cục ảnh trái và nút Thêm |
| [03-cart-390.png](03-cart-390.png) | Giỏ sau khi chọn món; trước khi gửi đơn |
| [04-order-confirmed-390.png](04-order-confirmed-390.png) | Phản hồi thành công từ máy chủ thật |

Kịch bản Chrome desktop/tablet/mobile: không tràn ngang ở 320, 390, 768 và 1440 px. Tại 390 px, nhấn ảnh mở chi tiết; nút Thêm dùng bàn phím chỉ thêm món; tải trang 1 qua API thật không nhân đôi thẻ. Gửi đơn, chọn **TIẾP TỤC CHỌN MÓN**, gửi thêm lần hai trong cùng phiên rồi tải lại; giỏ giữ rỗng sau khi xác nhận. MySQL ghi đúng **2 batch, tổng số lượng 2, tổng 90.000 ₫**.

Các ca hồi quy HTTP giả lập trong Playwright không được dùng làm nguồn ảnh của thư mục này.

**Lượt bổ sung: tìm món tiếng Việt.** Ảnh 01–04 ghi từ bản sửa `96686c0`; không chụp lại ở lượt này. [05-search-vietnamese-390.png](05-search-vietnamese-390.png) là ảnh mới trên Chromium 390 × 850, qua Spring Boot và MySQL 8.0.44 thử nghiệm thật: chọn danh mục **Cà phê kiểm thử**, bỏ lọc **Chỉ món có sẵn**, rồi tìm `Bạc xỉu`. Bản cũ trả HTTP 503; bản sửa trả HTTP 200, đúng một kết quả và không có cảnh báo. Trường tên món dùng UTF-8; trường mã món chỉ chứa ASCII, nên tìm từ khóa tiếng Việt không còn so sánh với cột mã. Hồi quy MySQL kiểm thêm phân trang và trường hợp dấu `%` được hiểu là ký tự thường.
