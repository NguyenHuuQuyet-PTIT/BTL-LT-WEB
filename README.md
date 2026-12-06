# Mân Đàn.FC

Dự án dùng React, Vite, Express và MongoDB Atlas.

## Chạy trên máy

Cần **Node.js 22.12 trở lên**, npm và một cơ sở dữ liệu MongoDB Atlas. Thực hiện các lệnh trong thư mục gốc của dự án.

```bash
npm ci
```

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

Đăng nhập tại cổng quản lý. Để nạp danh mục sân vào cơ sở dữ liệu mới, chạy `node scripts/import-court-directory.js` để xem trước. Thêm `--apply` khi muốn ghi vào MongoDB.

## Cấu hình theo tính năng

| Tính năng | Cấu hình trong `.env` |
| --- | --- |
| Xác thực email và đặt lại mật khẩu | Địa chỉ Gmail trong `SMTP_USER`, mật khẩu ứng dụng trong `SMTP_PASSWORD`. |
| Đăng nhập Google | Điền nhóm `GOOGLE_*` và cấu hình SMTP. Callback cục bộ là `http://127.0.0.1:5173/api/auth/google/callback`. |
| Xác thực SMS | Điền nhóm `TWILIO_*` nếu dùng Twilio Verify. |
| Trợ lý AI | `OPENAI_API_KEY` cho cổng khách và `MANAGEMENT_OPENAI_API_KEY` cho cổng quản lý. Model được chọn qua biến tương ứng trong tệp mẫu. |
| VietQR và đối soát | Điền nhóm `PAYMENT_*`. Trỏ webhook về `/api/payments/webhook` trên tên miền cổng khách. |

Khởi động lại ứng dụng sau khi sửa `.env`.

## Bản dựng và bản quyền

`npm run build` tạo bản dựng cổng khách tại `dist/` và cổng quản lý tại `dist-management/`.

[Thông báo bản quyền và ghi nhận nguồn dữ liệu](LICENSE)
