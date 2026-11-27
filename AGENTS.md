# Hướng dẫn dự án

## Phạm vi

- Xây dựng ứng dụng web fullstack đặt sân thể thao cho khách và chủ sân, dựa trên tài liệu bài tập và hướng dẫn dự án do người dùng cung cấp.
- Lộ trình đã được người dùng duyệt. Người dùng chọn MongoDB Atlas, giao diện sáng tông xanh, khung giờ 30 phút và yêu cầu thực hiện toàn bộ dự án.
- Tài liệu môn học yêu cầu React với Vite và React Router, tối thiểu 6 màn hình responsive; dùng Context cho đăng nhập và Redux Toolkit hoặc Zustand cho state dùng chung.
- Backend dùng Express, thiết kế REST API đúng method và mã trạng thái, có middleware xử lý lỗi. MongoDB và Mongoose là yêu cầu bắt buộc; dữ liệu phải có ít nhất 3 collection và quan hệ giữa chúng.
- Người dùng đã chọn MongoDB Atlas làm cơ sở dữ liệu duy nhất; không thêm Firebase hoặc Supabase.
- Các chức năng trong tài liệu gồm đăng nhập, quản lý sân, xem lịch trống, đặt và hủy sân, tìm kiếm, lịch sử và thống kê. Ngăn đặt trùng giờ và kiểm tra quyền truy cập ở backend.

## Cách làm

- Ưu tiên cách triển khai đơn giản, tận dụng thành phần sẵn có và chỉ thêm thư viện khi cần thiết. Không bỏ qua kiểm tra dữ liệu, phân quyền hay xử lý lỗi.
- Không ghi khóa API, mật khẩu hoặc nội dung `.env` vào Git. Cung cấp hướng dẫn chạy dự án và các biến môi trường cần thiết trong README khi hoàn thiện.
- Kiểm thử các luồng quan trọng, đặc biệt là đăng nhập, phân quyền và đặt sân trùng giờ; kiểm tra giao diện trên màn hình lớn và nhỏ.
- Người dùng yêu cầu thực hiện đầy đủ, không cần chia việc theo thành viên. Không tự tạo tên thành viên hoặc giả mạo đóng góp, commit.
