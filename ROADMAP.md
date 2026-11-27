# Lộ trình: Web đặt sân thể thao

Người dùng đã duyệt lộ trình và chọn MongoDB Atlas, giao diện sáng tông xanh, khung giờ 30 phút. Người dùng yêu cầu thực hiện toàn bộ dự án, không cần phân chia phần việc theo thành viên. Giao diện tham khảo luồng đặt sân tại datlich.alobo.vn với bảng màu riêng.

## 1. Yêu cầu từ tài liệu môn học

- Ứng dụng web fullstack, cho phép khách xem sân, xem lịch trống, đặt và hủy sân; chủ sân quản lý sân.
- React, Vite, React Router và ít nhất 6 màn hình có giao diện responsive. Dùng Context cho đăng nhập và Redux Toolkit hoặc Zustand để quản lý state.
- Express cung cấp REST API đúng method và mã trạng thái, có middleware xử lý lỗi. MongoDB với Mongoose có ít nhất 3 collection và có quan hệ giữa các collection.
- Các chức năng minh họa gồm quản lý người dùng và đăng nhập; thêm, sửa, xóa sân; đặt sân và chặn trùng giờ; tìm kiếm, phân trang, lịch sử đặt và thống kê doanh thu.
- Phần nâng cao gồm JWT, bcrypt, phân quyền và triển khai lên Internet. Hướng dẫn dự án cũng yêu cầu kiểm thử, bảo mật, README và thiết kế giao diện.
- Nhóm 3–4 người; phân công theo chức năng xuyên suốt giao diện, API và cơ sở dữ liệu. Mỗi thành viên phải có ít nhất một chức năng có thêm, sửa, xóa và giải thích được phần mình làm. Phân công phải khớp với đóng góp và lịch sử commit thực tế.

## 2. Quyết định kiến trúc đã duyệt

Tài liệu môn học bắt buộc MongoDB/Mongoose. Người dùng đã chọn MongoDB Atlas làm cơ sở dữ liệu duy nhất, thay yêu cầu Firebase/Supabase trong hướng dẫn dự án. Người dùng cho biết đã có tài khoản MongoDB Atlas; chuỗi kết nối sẽ được cấu hình riêng trong `.env`.


## 3. Các module dự kiến

1. **Tài khoản và phân quyền:** đăng ký, đăng nhập, quản lý tài khoản; Context cho phiên đăng nhập; JWT và bcrypt; kiểm tra quyền ở API.
2. **Danh sách và chi tiết sân:** xem sân, tìm kiếm, lọc, phân trang, xem lịch trống và chi tiết sân.
3. **Quản lý sân:** chủ sân thêm, sửa, xóa sân của mình và xem các lượt đặt liên quan.
4. **Đặt sân:** chọn ngày và khung giờ, giỏ đặt sân dùng Redux Toolkit, xác nhận đặt, xem lịch sử và hủy. Kiểm tra điều kiện đặt ngay tại backend; thiết kế ràng buộc dữ liệu để ngăn hai yêu cầu đồng thời đặt cùng một khung giờ.
5. **Thống kê:** lọc lịch sử và thống kê doanh thu từ các lượt đặt hợp lệ theo phạm vi được phép.

Mô hình dữ liệu dự kiến có tối thiểu `users`, `courts`, `bookings`; sân tham chiếu chủ sân, lượt đặt tham chiếu khách và sân. Các quy tắc xóa, trạng thái đặt và chính sách hủy sẽ được xác định rõ trong thiết kế trước khi triển khai. Không tích hợp thanh toán trực tuyến nếu không có yêu cầu bổ sung.

## 4. Màn hình và giao diện

Tối thiểu bảy màn hình: trang tìm sân, chi tiết sân và lịch trống, đăng nhập, đăng ký, giỏ hoặc xác nhận đặt sân, lịch sử đặt sân, quản lý sân; phần thống kê có thể là màn hình riêng hoặc nằm trong khu quản lý.

Giao diện sáng dùng xanh ngọc `#078C91`, khác bảng màu của trang tham khảo, ưu tiên thao tác tìm và đặt sân. Thiết kế có phiên bản máy tính và điện thoại, trạng thái đang tải, rỗng, lỗi, thành công và các tương tác hover, focus, mở hộp thoại. Tôn trọng tùy chọn giảm chuyển động. Bảng nhận diện được tạo trong Figma và Canva; giao diện sử dụng Tailwind CSS cùng các thành phần phù hợp với phạm vi dự án.

## 5. Thứ tự thực hiện sau khi được duyệt

1. Đặc tả vai trò, khung giờ 30 phút, trạng thái đặt và hủy, quan hệ dữ liệu và API.
2. Hoàn thiện thiết kế giao diện và các thành phần dùng chung; chuẩn bị dự án React/Vite, Express và cấu hình môi trường.
3. Xây dựng và kết nối từng module từ giao diện đến API và MongoDB Atlas.
4. Thực hiện xác thực và phân quyền theo vai trò và chủ sở hữu; kiểm tra dữ liệu đầu vào, xử lý lỗi và bảo vệ thông tin cấu hình.
5. Kiểm thử đăng ký, đăng nhập, quyền truy cập, CRUD sân, tìm kiếm, đặt/hủy, đặt đồng thời và thống kê; kiểm tra giao diện và thao tác trên máy tính lẫn điện thoại; sửa các lỗi phát hiện được.
6. Viết README gồm mô tả, công nghệ, mô hình dữ liệu, biến môi trường và cách chạy; giữ lịch sử đóng góp trung thực.
7. Thực hiện triển khai và kiểm tra đường dẫn công khai nếu quyền truy cập dịch vụ và cấu hình đám mây cho phép; thông báo cụ thể nếu cần người dùng đăng nhập hoặc cấp quyền.

## 6. Tình trạng hiện tại

- Đã đọc nội dung 5 slide và văn bản hướng dẫn, tạo `.gitignore`, `.env` và `AGENTS.md`; người dùng đã duyệt triển khai.
