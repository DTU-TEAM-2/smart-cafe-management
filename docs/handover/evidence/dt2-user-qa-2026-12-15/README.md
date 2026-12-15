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

## Vòng dùng thử bổ sung

- Tái hiện trên Chrome 390 và 1280 px: sau khi mở kết quả dịch vụ, focus vẫn ở nút sau lớp phủ, Tab thoát ra ngoài, Escape không đóng. Đổi hộp kết quả sang dialog native có tên/mô tả, giới hạn Tab trong hộp và trả focus về nút mở. Kiểm lại ở desktop, mobile và zoom trình duyệt 200% (361 × 322 CSS px).
- Màn tham gia hiển thị tên và mã bàn lấy từ API trước khi khách xác nhận. Địa chỉ chỉ dùng trên chính máy quản lý có cảnh báo trước khi chia sẻ QR với điện thoại.
- Hết hạn hoặc tab còn mở sau khi bàn đóng: báo rõ trạng thái, giữ giỏ và lịch sử đã lưu trên thiết bị, không lặp gửi đơn/gọi phục vụ. Nếu chưa rõ kết quả của đơn cũ, khuyên nhờ nhân viên đối chiếu trước khi đặt lại.
- Khi phản hồi tham gia bị mất sau khi máy chủ đã ghi nhận: lần thử lại sử dụng cùng quy chiếu ngẫu nhiên trong RAM, phục hồi đúng thiết bị và hạn dùng cũ; không thêm thiết bị và không đưa quy chiếu hay bearer lên URL. Không thay schema hoặc hạ kiểm tra quyền, hạn và trạng thái của bàn.
- Chạy hai lượt Chrome 200% với MySQL QA: ADMIN mở phiên; khách kiểm tên bàn và gửi đơn; STAFF thấy cùng đơn nhưng không có quyền thu tiền; khách mới bị chặn khi thanh toán; ADMIN thu tiền thử và đặt lại bàn; khách giữ tab cũ vẫn thấy món trong giỏ nhưng không gửi lại. Một lượt đã chặn phản hồi đúng sau khi backend nhận POST; trình duyệt thử lại thành công với cùng thông tin thiết bị. Cả hai lượt đối soát tổng doanh thu và không thấy nút bị che trong 78 lượt kiểm mỗi lần.
- Hồi quy bổ sung: 145 Playwright đạt, 5 bỏ qua đúng cấu hình thiết bị; 97 unit đạt; 4/4 MySQL integration của mở/tham gia QR và thử lại đạt. Playwright có ca giả lập HTTP; hai luồng Chrome/MySQL ở trên dùng backend thật. Các ảnh đều là dữ liệu thử.

- [Focus bàn phím ở 200% trên hộp thoại](07-customer-dialog-focus-200.png)
- [Tên và mã bàn trước khi tham gia](08-verified-table-200.png)
- [Thông báo phiên đã đóng và giỏ được giữ lại](09-ended-guest-cart-200.png)


## Vòng mô phỏng bàn phím và gián đoạn

- Khách dùng Tab, Shift+Tab và Escape ở chi tiết món, sửa số lượng và hủy món. Focus không thoát ra nền; đóng hộp trả focus về nút mở nếu nút vẫn còn. Khi đã hủy món và nút không còn, màn hình đơn nhận focus thay thế.
- Đóng rồi mở lại chi tiết ngay sau khi thêm món: bộ đếm của hộp cũ không đóng nhầm hộp mới.
- Chrome 200% với MySQL QA: mất phản hồi sau khi mở phiên khách và sau khi đã ghi đơn; thử lại dùng cùng phiên khách và cùng đơn. Số lượng mới được lưu từ chính giao diện sửa món.
- [Sửa số lượng bằng bàn phím ở 200%](10-edit-order-keyboard-200.png)
- [Xác nhận hủy món bằng bàn phím ở 200%](11-cancel-order-keyboard-200.png)
- Luồng thử bổ sung đi đủ ba vai trò đến thu tiền thử, đóng bàn và đối soát báo cáo; 84 lượt kiểm tra điều khiển, không thấy nút tràn hoặc bị che.
