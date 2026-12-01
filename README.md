# Mân Đàn.FC — Web đặt sân thể thao

## Yêu cầu

- Node.js từ **22.12** và npm.
- MongoDB Atlas có tài khoản database và cho phép kết nối từ máy của bạn.

## Cài đặt

Mở terminal trong thư mục dự án và cài các thư viện:

```bash
npm install
```

Nếu chưa có tệp `.env`, tạo tệp này từ `.env.example`:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

Mở `.env` và điền:

- `MONGODB_URI`: chuỗi kết nối tới MongoDB Atlas. Trong Atlas, lấy chuỗi tại **Connect → Drivers** và thêm IP của máy trong **Network Access**.
- `JWT_SECRET`: chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Có thể tạo bằng lệnh:

  ```bash
  node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
  ```

Giữ `PORT=4000` và để trống `VITE_CUSTOMER_ORIGIN`, `VITE_MANAGEMENT_ORIGIN` khi chạy trên máy. Không đưa tệp `.env` lên Git hoặc chia sẻ mật khẩu.

## Chạy dự án

```bash
npm run dev
```

- Trang khách: http://127.0.0.1:5173
- Trang quản lý: http://localhost:5175/owner/login
- Kiểm tra API: http://127.0.0.1:4000/api/health

Sau khi thay đổi `.env` hoặc mã backend, dừng ứng dụng bằng **Ctrl+C** và chạy lại `npm run dev`.

## Tìm đồng đội và đội nhóm

- Đăng nhập bằng tài khoản khách và mở **Tìm đồng đội** (`/community`) để đăng bài tìm người chơi, lọc theo môn và khu vực, tham gia hoặc rời trận và bình luận.
- Vào **Tài khoản → Đội nhóm** (`/teams`) để tạo nhóm, thêm thành viên bằng email hoặc số điện thoại, trò chuyện, xem thông báo và chia đều chi phí. Thành viên báo đã chuyển tiền và người tạo nhóm xác nhận trong ứng dụng. Việc chuyển tiền diễn ra bên ngoài ứng dụng.

## Cấu hình chức năng cần thiết

- **Xác thực email và quên mật khẩu:** điền `SMTP_USER` bằng Gmail gửi thư và `SMTP_PASSWORD` bằng [mật khẩu ứng dụng Google](https://myaccount.google.com/apppasswords). Khách cần xác thực email hoặc số điện thoại trước khi đặt sân.
- **Thanh toán VietQR:** điền `PAYMENT_BANK_CODE`, `PAYMENT_ACCOUNT_NO` và `PAYMENT_ACCOUNT_NAME`.
- **Đăng nhập Google, SMS và webhook thanh toán:** cấu hình dịch vụ tương ứng và điền các biến trong `.env.example` nếu sử dụng. URI chuyển hướng Google trên máy là `http://127.0.0.1:5173/api/auth/google/callback`.

## Tạo tài khoản admin

Đăng ký một tài khoản bằng email, xác thực email, rồi chạy:

```bash
npm run admin:grant -- email@example.com
```

Thay `email@example.com` bằng email đã đăng ký, sau đó đăng nhập tại trang quản lý. Nếu database chưa có sân, admin có thể thêm sân trong khu quản lý.
