# PR #26 / DT2-6 — Minh chứng chạy thật

Đối chiếu [DT2-6](https://duymanhdnvn20092005.atlassian.net/browse/DT2-6), [hợp đồng DT2-6](../../dt2-06-sales-income.md) và Figma LECKER: [Sơ đồ bàn](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=8-24), [Đơn hàng và tạo hóa đơn](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=8-45), [Hóa đơn](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=8-66), [Thu nhập](https://www.figma.com/design/7iFkUz20p6rE2fPC9Xn8rp?node-id=8-87). Các quyền ADMIN/STAFF giữ theo hợp đồng API hiện hành; không mở quyền thu tiền, in hay đặt lại bàn theo nhãn của prototype.

## Ảnh

Ảnh PNG chụp từ **Chromium + bản build frontend + Spring Boot/JDK 21 + MySQL 8.0.44** qua loopback, không chặn hay giả phản hồi HTTP. Dữ liệu bàn, món và tài khoản là dữ liệu tổng hợp trong schema kiểm thử cô lập; đăng nhập qua màn hình thật, không chèn token. BANK_TRANSFER chỉ ghi nhận thủ công trong cơ sở dữ liệu kiểm thử, không gửi tiền hoặc gọi cổng thanh toán.

| Màn hình | Minh chứng |
| --- | --- |
| Sơ đồ bàn đang phục vụ, trống và bảo trì | [Desktop 1440 px](01-so-do-ban-desktop.png) |
| Tạo hóa đơn chờ thanh toán và đọc snapshot | [Desktop 1440 px](02-hoa-don-cho-thanh-toan-desktop.png) |
| Xác nhận tiền / mã tham chiếu | [Desktop 1440 px](03-xac-nhan-thanh-toan-desktop.png) · [Mobile 390 px](06-xac-nhan-thanh-toan-mobile.png) |
| Hóa đơn PAID và nút in | [Desktop 1440 px](04-hoa-don-da-thanh-toan-desktop.png) |
| Thu nhập bao gồm đúng giao dịch đã ghi | [Desktop 1440 px](05-thu-nhap-desktop.png) |
| Phiên đã thanh toán đóng và bàn trở lại trống | [Desktop 1440 px](07-ban-trong-sau-khi-dat-lai.png) |

## Kiểm chứng

- Tích hợp từ HEAD PR trước sửa a96a864 với develop d69266e. Không thay schema, quyền, hay hợp đồng thanh toán.
- Live: đăng nhập ADMIN, tạo bill trả 201, xác nhận trả 200 cùng mã tham chiếu, kiểm snapshot PAID và chính xác 91.000 VND, kiểm bản PDF A4 chứa đủ hai món đã lưu và tổng tiền, reset trả 204, bàn về Trống, doanh thu phản ánh giao dịch. Bảng không bị cắt cột trên viewport nhỏ; hộp thoại không tràn ở 320, 375, 390, 640, 641, 768, 950, 951, 1024 và 1440 px.
- Lint, build và frontend unit 33/33. Playwright Sales/Billing desktop và mobile 80/80; suite hồi quy browser có HTTP fixture, **không dùng những phản hồi đó trong ảnh**.
- Maven trên MySQL độc lập: SalesMySqlTest / BillMySqlIntegrationTest / IncomeWindowTest / HeaderTokenFilterMySqlTest tổng 39/39. Registry và Git Flow: 17/17.
- Chưa nghiệm thu máy in vật lý, cổng thanh toán bên ngoài hay cơ chế phát thông báo khi nhà cung cấp thanh toán xác nhận. Không dùng minh chứng để kết luận đã triển khai hoặc pixel-perfect trên toàn bộ Figma.
