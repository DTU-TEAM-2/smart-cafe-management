# DT2-2 Đăng ký tài khoản khách hàng

Yêu cầu ngày 04/12/2026 mở đăng ký từ màn hình đăng nhập, sau khi phần giao diện giữ chỗ được bàn giao ở [DT2-2 frontend](dt2-2-frontend-isolation.md). Khách nhập tên đăng nhập, email, mật khẩu và xác nhận mật khẩu. Cả bốn ô đăng ký và hai ô đăng nhập hiển thị dấu `*`. Khi gửi form với ô trống, ô tương ứng có viền đỏ và thông báo riêng.

- Mật khẩu đăng ký có ít nhất 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt. Giới hạn hiện có là 64 ký tự và 72 byte UTF-8 cho BCrypt. Tên đăng nhập có tối đa 64 ký tự ASCII thuộc nhóm chữ, số, dấu chấm, gạch ngang và gạch dưới. Hệ thống dùng tên đăng nhập làm tên hiển thị ban đầu vì form chỉ yêu cầu bốn ô.
- Hệ thống gửi OTP 6 số qua SMTP hiện có. Người đăng ký chỉ có thể đăng nhập sau khi xác minh thành công. Máy chủ lưu vai trò `CUSTOMER`, trạng thái `ACTIVE` và thời điểm xác minh email trong cùng transaction với thao tác tiêu thụ OTP.
- Lần nhập sai thứ 5 khóa đăng ký cho email đó trong 24 giờ tính từ lần sai thứ 5. Email được chuẩn hóa trước khi xác định trạng thái. Yêu cầu mã mới vô hiệu hóa mã trước và giữ số lần đã nhập sai. Mã mới có thời hạn `OTP_VALIDITY_SECONDS`, mặc định 600 giây. Giới hạn gửi là mỗi 60 giây và tối đa 5 yêu cầu trong một giờ cho mỗi email.
- Nút **Gửi lại mã** dùng token và thông tin của lần đăng ký hiện tại. Khi SMTP chấp nhận thư mới, mã và token đổi. Khi gửi lại thất bại, người dùng thấy lý do và vẫn có thể dùng mã trước nếu còn hạn. Quyền gửi lại hết hạn theo `PENDING_REGISTRATION_VALIDITY_SECONDS`, mặc định 24 giờ kể từ lần cấp token gần nhất. Gửi lại cùng một xác minh thành công trước khi OTP hết hạn cho cùng kết quả và chỉ tạo một tài khoản.
- Màn hình đăng ký thành công có nút **Đăng nhập ngay** dẫn tới `#login`.

Các endpoint được mô tả trong [OpenAPI](../api/dt2-2-registration.yaml). `VITE_AUTH_PROXY_TARGET` định tuyến cả ba endpoint tới Auth khi chạy tách dịch vụ. Cấu hình `SMTP_*` có trong `backend/.env.example` và dùng chung cấu hình gửi OTP khôi phục mật khẩu.

Đối chiếu [hợp đồng database](../architecture/database-contract.md) và DDL `V20261113_01__smart_cafe_schema.sql`. `auth_otp_challenges` lưu một challenge đăng ký trên mỗi địa chỉ. `auth_otp_limits` lưu hạn mức gửi theo địa chỉ và mục đích. `users` lưu tài khoản đã xác minh với unique key cho tên đăng nhập và email. Dữ liệu chờ xác minh gồm email, hash OTP, số lần thử, hạn dùng và trạng thái gửi. Trình duyệt giữ thông tin form trong bộ nhớ đến khi xác minh hoặc rời trang. Phần này sử dụng schema hiện có và quyền triển khai database vẫn theo hợp đồng bàn giao.

## Kiểm chứng trên nhánh `feature/cf-03_customer-registration`

- Lint, production build, 33 unit test frontend và 92 ca Playwright của nhóm Auth đạt. Playwright dùng phản hồi API kiểm thử để kiểm tra giao diện và bàn phím trên desktop, mobile.
- Maven `verify` cho `RegistrationIntegrationTest`, `OtpServiceTest` và `OtpIntegrationTest` đạt 44/44 trên MySQL `_test` sạch. Bao phủ biên 24 giờ, mã hết hạn, đổi thông tin xác minh, lỗi gửi mail và tạo tài khoản đồng thời.
- Maven `verify` toàn dự án trên schema `_test` mới nạp DDL CI đạt 513 ca, 0 lỗi và 1 ca Browser Menu opt-in được bỏ qua. Lượt trước trên schema dùng lại gặp lỗi dữ liệu có sẵn và thiếu cột News. Kết quả trên schema mới xác nhận bản cuối.
- Chromium với Spring Boot, MySQL `_test` và SMTP loopback đã nhận OTP, thấy tài khoản chỉ xuất hiện sau khi mã đúng và đăng nhập bằng tài khoản vừa tạo. SMTP của môi trường triển khai chưa được kiểm chứng.

### Bổ sung gửi lại mã và email thật ngày 04/12/2026

- Bản local dùng cấu hình Gmail SMTP có sẵn. Chromium gọi cả **Tạo tài khoản** và **Gửi lại mã** qua Spring Boot thật. Gmail SMTP chấp nhận hai thư và ứng dụng đổi token ở lần gửi lại. Kiểm thử gửi dùng schema `_test` riêng. Việc thư xuất hiện trong hộp thư người nhận chưa được quan sát.
- Maven `verify` cho đăng ký và OTP khôi phục đạt 28/28 trên MySQL `_test`. Lint, production build, 33 unit test và 34 ca Playwright liên quan đạt. Kiểm thử bao phủ mã cũ khi gửi lỗi, thay mã khi gửi thành công, hạn chờ, khóa email và điều hướng đăng nhập.
