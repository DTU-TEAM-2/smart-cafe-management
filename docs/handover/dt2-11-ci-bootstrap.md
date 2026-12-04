# DT2-11 — CI bootstrap, 04/12/2026

Nguồn: PR #36, CI run404/head536010b. `Production menu smoke` dừng ở tải Maven trước khi package/test, log `wget: Failed to fetch ...apache-maven-3.10.0-bin.zip`; Backend MySQL fail theo dependency đó. Các Maven suite khác đã đạt. Hai UI shard chậm tại cài system dependencies rồi cuối cùng đạt85 và80 tests (5 skip), không phải lỗi chức năng UI. Runner thực tế là ubuntu-26.04; log dependency solving kéo dài khoảng12 phút, còn test khoảng1 phút.

## Thay đổi

- Đồng bộ `develop@d69266e`/PR #39 đã merge, giữ image Playwright1.64.1-noble pin digest, guard khớp lockfile, frontend-checks riêng, đầy đủ8 browser shards và required gate. Không viết lại phần CI mới của nhóm.
- Wrapper giữ URL/version hiện hành, retry3 lần mỗi downloader với backoff10/20 giây; khi wget thất bại hết lượt thì fallback curl tối đa3 lượt. Chỉ retry download, không retry Maven/test; lỗi checksum khi được cấu hình vẫn chặn thực thi, không fallback để bỏ qua checksum.
- Cache Maven distribution key theo OS/arch và toàn file wrapper properties; thêm bước bootstrap `mvnw -v` riêng, timeout5 phút và verbose để thấy lỗi tải trước bước verify/package. Baseline properties không có distributionSha256Sum; không mô tả cache này là đã xác minh SHA ở production và không tự đổi policy checksum. Fixture vẫn kiểm chức năng xác minh SHA khi được cấu hình.
- Production smoke trên Ubuntu24.04 dùng helper tải đúng Chromium của package-lock, tối đa3 lượt/120 giây mỗi lượt, có kill-after và launch probe30 giây. Không chạy APT không giới hạn trong smoke. Probe tạo page about:blank rồi đóng browser; thiếu thư viện hoặc launch lỗi làm CI fail thật, không được retry/ignore như lỗi tải.
- Helper chỉ áp dụng production smoke. UI shards đã dùng image có browser/dependencies từ PR #39, giữ nguyên. Không đổi test selection, permission, trigger, kết quả gate, database/schema hoặc ứng dụng.

## Kiểm chứng local

- Maven bootstrap:5 nhóm/9 tình huống với downloader thật và HTTP fixture loopback đạt; gồm wget→curl sau3 lỗi, recovery sau2 lỗi, persistent fail có giới hạn, checksum sai và Maven exit7 chỉ chạy một lần. Test harness bỏ thời gian sleep, không thay downloader/checksum/Maven execution.
- Chromium helper:3 test flow bằng transport/process stubs đạt: lỗi tải2 lần rồi thành công/probe1 lần; lỗi tải kéo dài dừng3 lượt/không probe; lỗi launch exit7 được giữ và không retry. Có kiểm deadline truyền cho timeout và CLI không dùng --with-deps. Đây không phải chứng minh browser Linux thực đã khởi động; CI mới xác minh probe và smoke thật.
- Shell syntax đạt; YAML parse và so sánh với develop xác nhận browser container/matrix, frontend checks/gate, backend gate, service MySQL, permission/trigger/concurrency giữ nguyên; wrapper properties nguyên byte về nội dung. Registry/inventory và17/17 skills/Git Flow tests đạt; diff whitespace đạt.
- Aikido đã gọi nhưng không đọc được token keychain/scanner, không có scan pass. Graphify catalog trước đó vẫn lỗi pdfjs-dist; dùng source/diff thực, không publish index/cache.

Kết quả CI của head mới xem Checks PR #36; không dùng local bootstrap fixture hoặc CI head cũ để tuyên bố CI mới xanh. Sửa workflow cần owner review theo CODEOWNERS trong hai approval độc lập mới; không tự merge/deploy.

Tham khảo: [Playwright CI](https://playwright.dev/docs/ci), [Ubuntu24.04 runner image](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md). Runner24.04 đã có Chrome/Chromium; launch probe xác minh thư viện trên chính runner, không chỉ giả định từ danh mục phần mềm.

Skills: root-cause-debugging và git-sync-handoff tại `C:/Users/user/.codex/skills/<identifier>/SKILL.md`; cafe-quality/cafe-review tại `.agents/skills/<identifier>/SKILL.md`. Hạn mức duyệt lệnh đã được reset trước khi tiếp tục; không đổi công cụ để vượt bước duyệt bị lỗi.
