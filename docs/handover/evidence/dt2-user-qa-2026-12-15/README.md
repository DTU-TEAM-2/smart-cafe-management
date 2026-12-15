# QA Chrome 200%: nhân viên và phiên gọi món LECKER

- Bản kiểm tra: `bugfix/dt2-10_user-qa`, gốc develop `5ebfd46`; React production build, Spring Boot và MySQL 8.0.44 tách biệt, dữ liệu giả lập. Không thay schema. Flyway provision một migration chuẩn, validate pass, lần chạy lại không thêm migration.
- Zoom trình duyệt thật: `chrome.tabs.setZoom = 2`, xác minh `getZoom = 2` và DPR 1 → 2. Hai bề rộng vật lý quan sát 1322 và 722 px cho viewport CSS 661 và 361 px. Ảnh lấy từ toàn bộ bề mặt trình duyệt, không xén nửa màn hình.
- Rà 518 lượt kiểm từng control trên hai bề rộng: đăng nhập, quên mật khẩu, Admin, hồ sơ, Staff, danh sách và form nhân viên, phản hồi, món, bàn, hóa đơn, thống kê, thu nhập, tin tức, sơ đồ/chi tiết bàn, thực đơn, giỏ, dịch vụ và hộp thoại khách. Đưa từng control vào vùng nhìn, kiểm cắt ngang/cắt chữ và thử điểm bấm; các nút nghiệp vụ trong luồng bên dưới được thao tác thật. Không phát hiện cắt hoặc che trong vòng chốt.
- Ba lượt đầy đủ ở 200% (TB101/TB102/TB103, 78 lượt control mỗi lần): quản lý mở bàn và nhận QR; khách ở profile Chrome mới tham gia và đặt QA Latte 40.000 ₫; từ chối khách mới sau lập hóa đơn; xác nhận tiền mặt giả lập; đặt lại bàn. Tổng doanh thu màn Thu nhập, tổng thống kê và tổng theo phương thức cùng khớp trên dữ liệu tích lũy ở mỗi lượt. Không có giao dịch tiền thật.
- Hồi quy: backend QR 8/8 HTTP/MySQL; frontend 97/97 unit, 32/32 Playwright QR/no-session/bàn, 33 Playwright trang chủ/no-session/dashboard đạt với 5 ca được cấu hình bỏ ở thiết bị không áp dụng. Hai nhóm frontend có các kiểm tra giao nhau. Nhóm dashboard/nhân viên trước khi mở rộng QR: 26/26.
- Tự review: quyền chỉ ADMIN được mở; khách phải có mã mời ngắn hạn của đúng bàn/phiên, chống tạo đơn khi chưa có phiên, chặn từ CHECKOUT hoặc hóa đơn chưa hủy, mỗi token cấp mới tách lưu trữ thiết bị, không truyền bearer qua URL, không log dữ liệu nhạy cảm trong bằng chứng. Giữ hợp đồng API tra QR cũ, thanh toán và reset hiện có.
- Giới hạn: không deploy, không xác nhận cổng thanh toán thật, vận hành trên điện thoại thật, Firebase/Cloudinary/SMTP production hay mọi tổ hợp trạng thái. Mã mời minh họa được che khỏi ảnh và phiên QA đó đã đóng; toàn bộ nội dung ảnh là dữ liệu thử.

## Ảnh chụp từ bản chạy

- [Staff: lối vào bán hàng ở 200%](01-staff-dashboard-200.png)
- [Admin: QR tại bàn ở 200%, che mã mời](02-admin-qr-200-redacted.png)
- [Khách xác nhận tham gia bàn](03-guest-join-200.png)
- [Khách đặt món thành công](04-guest-order-200.png)
- [Từ chối khách mới lúc đang thanh toán](05-guest-checkout-blocked-200.png)
- [Thu ngân: xác nhận hóa đơn 40.000 ₫](06-cash-confirmation-200.png)
