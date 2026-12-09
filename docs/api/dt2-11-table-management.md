# DT2-11 — API quản lý bàn

Nguồn nghiệp vụ: [yêu cầu](../handover/dt2-11-source/requirements.txt), [câu trả lời QA 24–29](../handover/dt2-11-source/qa-answers-2026-12-02.md), [Jira](https://duymanhdnvn20092005.atlassian.net/browse/DT2-11).

Tất cả endpoint dưới `/api/v1/admin/tables` yêu cầu bearer của module Auth và role ADMIN hiện hành. Cookie không xác thực API; dùng cùng matcher `/api/v1/admin/**` hiện có. STAFF tiếp tục xem `/api/v1/sales/tables`. Không thay CSRF, issuer hoặc role của module khác.

| Method/path | Request | Kết quả |
| --- | --- | --- |
| GET | `?page=0&size=10` | `{items,total,page,size}`; chỉ bàn chưa ARCHIVED, thứ tự code/id |
| GET | `?field=code&keyword=tb00` hoặc `?field=state&keyword=Tốt` | Tìm mã chuỗi con literal, không phân biệt hoa/thường; trạng thái đúng nhãn Tốt/Lỗi |
| GET `/{id}` | PK số nguyên | Thông tin bàn đang tồn tại |
| POST | `{"code":"TB001","state":"Tốt"}` | 201 + Location; mã trim/uppercase theo `TB[0-9]{3}`, tên tự tạo, QR UUID, version 0 |
| PATCH `/{id}` | `{"state":"Lỗi","expectedVersion":0}` | 200; chỉ sửa trạng thái và tăng version |
| DELETE `/{id}` | `?expectedVersion=1` | 204; status ARCHIVED, tăng version; giữ lịch sử và unique code |

Một item: `{"id":"101","code":"TB001","name":"Bàn TB001","status":"ACTIVE","state":"Tốt","empty":true,"version":0}`. ID là chuỗi PK, code mới là mã hiển thị; `empty` do server đọc phiên hiện hành, không phải trường sửa. Bàn OUT_OF_SERVICE vẫn xuất hiện ở quản lý/bán hàng; QR resolver từ chối phục vụ bàn đó. ARCHIVED ẩn khỏi các danh sách và QR trả 404.

`version`/PATCH `expectedVersion` giữ contract JSON integer của Java long (0–9223372036854775807), không đổi schema hoặc giới hạn xuống JS safe integer. Client đọc bằng lossless-json đã có, giữ version dưới dạng chuỗi canonical trong bộ nhớ và phát lại numeric token nguyên vẹn bằng serializer lossless; DELETE dùng chuỗi decimal chính xác trong query. Server từ chối số thập phân/exponent, string/boolean/array và ngoài signed long ở PATCH; query DELETE từ chối định dạng không canonical hoặc ngoài range.

Client chỉ chấp nhận HTTP GET/PATCH200, POST201, DELETE204. GET xác thực record, ID/version, state/status, occupancy, metadata page/size/count và ID/code không trùng trước khi hiển thị; dữ liệu sai bị ẩn và cho tải lại. POST phải khớp mã/tên/trạng thái/version0; PATCH khớp ID/mã/tên/trạng thái và version tăng đúng1. Phản hồi ghi sai được coi là chưa rõ kết quả trước khi reset draft, không gửi lại tự động.

Phân trang page≥0, size 1–100. Không truyền field/keyword để Show List Table. Tìm trống trả 400 `Please enter a keyword!`; kết quả rỗng trả 200 items rỗng để FE báo không tìm thấy. Dữ liệu thiếu/sai trạng thái/định dạng mã trả 400 `Some of fields are invalid!`; code trùng kể cả bàn ARCHIVED trả 409 `The ID has existed!`; không tìm thấy/đã ẩn trả 404. Phiên OPEN/CHECKOUT hoặc version cũ trả 409. Lỗi dùng Problem Details; lỗi DB trả 503 không lộ SQL. Không chọn Edit/Remove được FE chặn với `No table is chosen`.

Transaction khóa hàng cafe_tables, kiểm version, rồi đọc khóa hiện hành của các phiên OPEN/CHECKOUT trước cập nhật. Điều này tuần tự hóa hai người sửa và giữ thứ tự khóa với Sales. Bên mở phiên trong tương lai phải khóa/kiểm status bàn trước khi tạo phiên; FK không tự kiểm status nghiệp vụ. Chức năng này không tạo phiên và không thay contract kích hoạt/reset.

FE dùng lại bố cục quản lý bàn ở `#admin-tables`, thêm link từ dashboard ADMIN; preview development `/preview/tables` tiếp tục độc lập. Production gửi CRUD/tìm/phân trang lên server, hủy đọc cũ khi đổi tìm kiếm/trang, bỏ response khi unmount, khóa thao tác đang gửi và cho tải lại khi lỗi. Không tự thử lại mutation không rõ kết quả; tải lại trước khi thao tác lại.

Sau lỗi ghi xác định (như 400/409), form giữ draft và version ban đầu, không tự nhận version mới từ danh sách. Tải lại hỏi xác nhận bỏ draft rồi đóng editor trước khi đọc dữ liệu mới. Lỗi mạng/timeout/5xx hoặc không đọc được phản hồi thành công được coi là chưa rõ kết quả: khóa ghi lại, cho đóng hộp xóa và tải lại danh sách trước thao tác tiếp. Escape không đóng hộp xóa khi request đang gửi. Thông báo thiếu dữ liệu/chưa chọn/từ khóa trống/không tìm thấy giữ nội dung SRS kèm hướng dẫn tiếng Việt.

401 chỉ expire đúng snapshot AuthContext đã gửi request; 403 ẩn dữ liệu, khóa màn quản lý và xác minh lại identity/quyền, không lặp vô hạn nếu tài khoản vẫn ADMIN. Phản hồi trễ từ token cũ không tác động phiên mới. Guard rời route dùng chung HomeShell bảo vệ Back/hash/link home và beforeunload; dialog được render cả ở nhánh quản lý trả về sớm. Không cho rời route nội bộ khi mutation còn chạy; sau lỗi chưa rõ có thể quyết định rời, khi quay lại phải GET thành công trước khi ghi. Abort phía browser không bảo đảm hoàn tác request đã đến server; version/unique/transaction vẫn là hàng rào backend. Preview không phụ thuộc AuthContext và tiếp tục độc lập.

Không migration, seed startup hoặc ghi database hệ thống. Dùng DDL verified 20261113.1; vận hành thật cần môi trường đã đối chiếu tương thích, không chuyển lineage legacy tự động.
