# Mân Đàn.FC

## Chạy trên máy

Cần **Node.js 22.12 trở lên**, npm và một cơ sở dữ liệu MongoDB Atlas.

Nếu chưa có `.env`, sao chép tệp mẫu. Trên Windows dùng `Copy-Item .env.example .env`. Trên macOS hoặc Linux dùng `cp .env.example .env`. [Tệp `.env.example`](.env.example)

| Biến | Giá trị |
| --- | --- |
| `MONGODB_URI` | Chuỗi kết nối lấy từ **Atlas → Connect → Drivers**. Thêm IP máy vào **Network Access**. |
| `JWT_SECRET` | Chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Có thể tạo bằng `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. |

Giữ `PORT=4000` và để trống `VITE_CUSTOMER_ORIGIN`, `VITE_MANAGEMENT_ORIGIN` khi chạy cục bộ. Lưu khóa và mật khẩu trong `.env` trên máy.

```bash
npm run dev
```

| Cổng | Địa chỉ |
| --- | --- |
| Khách | [127.0.0.1:5173](http://127.0.0.1:5173) |
| Quản lý | [localhost:5175/owner/login](http://localhost:5175/owner/login) |
| Kiểm tra kết nối API | [127.0.0.1:4000/api/health](http://127.0.0.1:4000/api/health) |

## Thiết lập lần đầu

Với cơ sở dữ liệu mới, cấu hình email, đăng ký một tài khoản ở cổng khách và xác thực email. Cấp quyền quản trị bằng lệnh sau, thay `email@example.com` bằng email đã đăng ký.

```bash
npm run admin:grant -- email@example.com
```
## Cấu hình theo tính năng

| Tính năng | Cấu hình trong `.env` |
| --- | --- |
| Đăng nhập Google | Điền nhóm `GOOGLE_*` và cấu hình SMTP. Callback cục bộ là `http://127.0.0.1:5173/api/auth/google/callback`. |
| Xác thực SMS | Điền nhóm `TWILIO_*` nếu dùng Twilio Verify. |
| Trợ lý AI | `OPENAI_API_KEY` cho cổng khách và `MANAGEMENT_OPENAI_API_KEY` cho cổng quản lý. Model được chọn qua biến tương ứng trong tệp mẫu. |
| VietQR và đối soát | Điền nhóm `PAYMENT_*`. Trỏ webhook về `/api/payments/webhook` trên tên miền cổng khách. |

Khởi động lại ứng dụng sau khi sửa `.env`.

## >>>>> Phân công công việc <<<<<

| Tính năng | Phạm vi thực hiện | File liên quan | Người thực hiện | Commit |
| --- | --- | --- | --- | --- |
| Khởi tạo và phát triển dự án | Thiết lập React, React Router và hai cổng Vite. Tổ chức Express theo router, cấu hình proxy `/api` và lệnh chạy cục bộ. | [Cấu hình Vite](vite.config.js), [route React](src/App.jsx), [app Express](server/app.js), [lệnh npm](package.json). | Quyết, Tuyên, An Dương | [3153f66](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3153f66c56acec87b937bd81ac94e7047039cb98), [0b27c63](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/0b27c63c105598e4140c317dfab22f640fb24c27) |
| Thiết kế giao diện | Xây dựng bố cục, thanh điều hướng và phong cách hiển thị cho cổng khách và cổng quản lý. Điều chỉnh giao diện cho máy tính và điện thoại. | [Bố cục cổng khách](src/components/Layout.jsx), [bố cục cổng quản lý](src/components/ManagementLayout.jsx), [CSS chung](src/index.css), [CSS quản lý](src/management.css). | Quyết | [c6b905e](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/c6b905e4f64b12a52dc690e70e96d8da2f9a13bc), [17130db](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/17130db0654c5e76698d186c95c6e7ad2d65ef6b) |
| Thiết kế và cấu hình cơ sở dữ liệu | Thiết lập MongoDB Atlas và `MONGODB_URI`. Định nghĩa quan hệ người dùng, sân và lịch đặt, tạo chỉ mục và chuẩn bị dữ liệu mẫu. | [Mẫu biến môi trường](.env.example), [kết nối MongoDB](server/index.js), [models](server/models), [nạp dữ liệu mẫu](server/seed.js). | Quyết, Tuyên | [3153f66](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3153f66c56acec87b937bd81ac94e7047039cb98), [f386b03](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/f386b036b21a852beb4c9c42681ceafa67ea4cf6) |
| Triển khai và kiểm tra bản chạy | Build cổng khách và cổng quản lý, cấu hình biến môi trường trên Vercel, kiểm tra URL và kết nối CSDL qua `/api/health`. | [Cấu hình build](package.json), [Vercel](vercel.json), [API triển khai](api/index.js). | Quyết | [3153f66](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3153f66c56acec87b937bd81ac94e7047039cb98), [e81f4db](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/e81f4db4c52b1569310e6d1ff2d97bad33c9418c) |
| Kiểm thử và tích hợp | Kiểm tra các luồng đăng nhập, phân quyền, thêm/sửa/ẩn sân, chống đặt trùng giờ và giao diện trên điện thoại. | [Lệnh kiểm thử](package.json), [API đặt sân](server/routes/bookings.js), [middleware xác thực](server/middleware/auth.js). | Quyết | [466882e](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/466882e936c77fe15684ce076d7b0b9e9b9ceb08), [220899d](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/220899de315baa952a414a46d3e4616bcefc2b62) |
| Quản lý sân | [Giao diện chủ sân](src/pages/Owner.jsx) để thêm sân, sửa giá hoặc giờ hoạt động, ẩn sân và mở lại. | [API sân](server/routes/courts.js) tạo, sửa và xóa mềm sân bằng `active: false`. [API chủ sân](server/routes/owner.js) khôi phục sân. [Model Court](server/models/Court.js) lưu sân và tham chiếu chủ sân. | Quyết, Tuyên, An Dương | [3153f66](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3153f66c56acec87b937bd81ac94e7047039cb98), [109a9a6](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/109a9a670552b14e1a53b183d15eb4938f678ddd) |
| Xem lịch, đặt và hủy sân | [Chi tiết sân](src/pages/CourtDetail.jsx), [giỏ đặt sân](src/pages/Cart.jsx) và [lịch sử](src/pages/Bookings.jsx). Quản trị viên đổi giờ trong [hộp đổi lịch](src/components/AdminBookingEditDialog.jsx). | [API lịch trống](server/routes/courts.js), [đặt/hủy sân](server/routes/bookings.js) và [đổi lịch](server/routes/admin.js). [Model Booking](server/models/Booking.js) lưu các khung 30 phút và có chỉ mục chống trùng giờ. | Quyết | [9ea8b16](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/9ea8b16a1d973f2c35a707dec054d8940209cd2d), [3de972a](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3de972a114dce7465ae3a7a24eaa1248d47b7f63) |
| Đánh giá sân | [Tab Đánh giá](src/pages/CourtDetail.jsx) cho khách có lịch đã xác nhận gửi, sửa và xóa đánh giá của mình. | [API đánh giá](server/routes/courts.js) tạo hoặc cập nhật theo cặp sân và khách, xóa đánh giá rồi tính lại điểm sân qua [model Review](server/models/Review.js). | Tuyên, An Dương | [109a9a6](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/109a9a670552b14e1a53b183d15eb4938f678ddd) |
| Quản lý giải đấu | [Trang quản lý giải](src/pages/ManageTournaments.jsx) để tạo giải, duyệt đội, xếp hoặc sửa lịch trận và hủy giải. [Trang giải](src/pages/Tournaments.jsx) cho khách xem và đăng ký đội. | [API giải đấu](server/routes/tournaments.js) lưu [Tournament](server/models/Tournament.js), giữ hoặc nhả các khung sân liên quan trong [Booking](server/models/Booking.js). | Tuyên | [6c23eec](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/6c23eecb8a96543e490cf71bce79e54a5f27213f) |
| Đăng ký, đăng nhập và phân quyền | [Form tài khoản](src/pages/Auth.jsx), [hồ sơ](src/pages/Account.jsx) và [AuthContext](src/AuthContext.jsx) đồng bộ trạng thái đăng nhập. | [API xác thực](server/routes/auth.js) dùng bcrypt và JWT. [Middleware](server/middleware/auth.js) kiểm tra phiên và vai trò lưu trong [User](server/models/User.js). | Quyết | [3153f66](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/3153f66c56acec87b937bd81ac94e7047039cb98), [0373534](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/0373534c7a377f2689b975f539e7448562086251) |
| Tìm kiếm sân, lịch sử và thống kê | [Trang tìm sân](src/pages/Home.jsx) lọc và phân trang. [Lịch sử](src/pages/Bookings.jsx) và [giao diện chủ sân](src/pages/Owner.jsx) hiển thị đơn đặt và báo cáo. | [API tra cứu](server/routes/courts.js), [lịch sử khách](server/routes/bookings.js) và [thống kê chủ sân](server/routes/owner.js) đọc `Court` và `Booking`. | Quyết | [9d242c2](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/9d242c2fd519ab1cfe7395fe87b269e212ccb0f1), [4a68a80](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/4a68a806a9bd4692d290c931d1d684bef8d255af) |
| Thanh toán VietQR và mã giảm giá | [Giỏ đặt sân](src/pages/Cart.jsx) hiển thị giá và mã VietQR. [Trang quản lý mã](src/pages/AdminCoupons.jsx) tạo, cập nhật hoặc tạm dừng mã giảm giá. | [API đặt sân](server/routes/bookings.js) tính lại giá và tạo đơn. [Webhook](server/routes/payments.js) đối soát giao dịch. [Model Coupon](server/models/Coupon.js) lưu điều kiện ưu đãi. | Quyết | [4425a98](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/4425a98199e8ff561c930dec4398a7982fcb612b), [1d81d5a](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/1d81d5a8cb61bef237b05f9266c1df07f4e6c656) |
| Tìm đồng đội và nhóm chơi | [Trang cộng đồng](src/pages/Community.jsx) cho đăng, tham gia hoặc đóng bài. [Trang nhóm](src/pages/Teams.jsx) cho mời thành viên, nhắn tin và chia chi phí. | [API cộng đồng](server/routes/community.js) quản lý [bài tìm trận](server/models/MatchPost.js), [nhóm](server/models/TeamGroup.js), [tin nhắn](server/models/TeamMessage.js) và [khoản chia](server/models/TeamExpense.js). | An Dương | [59c6e10](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/59c6e103bf3de5c112a2bf50e4c30918b4082278) |
| Tích hợp và cấu hình chatbot | Cấu hình API key và model OpenAI riêng cho cổng khách và cổng quản lý. Nối ô chat với API tương ứng để khách tìm sân, xem khung giờ và người quản lý tra lịch, báo cáo. | [Mẫu biến môi trường](.env.example), [giao diện chatbot](src/components/AIChatWidget.jsx), [API trợ lý khách](server/routes/assistant.js), [API trợ lý quản lý](server/routes/management-assistant.js). | An Dương | [da708d0](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/da708d0c35d8c4dfcfcb41e382cfdf1d765d0923), [fea87d3](https://github.com/NguyenHuuQuyet-PTIT/BTL-LT-WEB/commit/fea87d3fc9f731c613ffdacc76c01ecf814727a3) |

## Bản dựng và bản quyền

`npm run build` tạo bản dựng cổng khách tại `dist/` và cổng quản lý tại `dist-management/`.

[Bản quyền, nguồn dữ liệu và giấy phép bên thứ ba](LICENSE)
