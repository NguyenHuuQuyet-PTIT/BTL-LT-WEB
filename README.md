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

Để nạp danh mục 50 sân tham khảo, chạy `npm run seed:catalog` sau khi đã có tài khoản admin hoặc chủ sân. Có thể chỉ định tài khoản quản lý qua `SEED_OWNER_EMAIL` trong `.env`. Lệnh dùng lại hồ sơ mẫu đã nhận diện và giữ ID, lịch đặt cùng giá đang cấu hình. Ảnh được lưu trong dự án. Lịch, giá đặt và đánh giá của khách được quản lý trên Mân Đàn.FC.

```bash
npm run dev
```

- Trang khách: http://127.0.0.1:5173
- Trang quản lý: http://localhost:5175/owner/login
- Kiểm tra API: http://127.0.0.1:4000/api/health

Sau khi thay đổi `.env` hoặc mã backend, dừng ứng dụng bằng **Ctrl+C** và chạy lại `npm run dev`.

## Cấu hình chức năng cần thiết

- **Dự báo thời tiết:** dữ liệu lấy từ [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Dự báo thông thường hiển thị khoảng nhiệt độ và xác suất mưa cao nhất theo giờ của ngày đó. API miễn phí dành cho dự án phi thương mại. Xem [điều khoản Open-Meteo](https://open-meteo.com/en/terms) nếu triển khai thương mại.
- **Dự báo đến 30 ngày:** 16 ngày đầu dùng dự báo thông thường. Ngày 17 đến 30 dùng [Open-Meteo GEFS 0,5°](https://open-meteo.com/en/docs/ensemble-api) và có nhãn dự báo xa. Tỷ lệ mưa ở phần này là tỷ lệ thành viên mô hình có tổng lượng mưa trong ngày từ 1 mm trở lên. Gợi ý đặt sân chỉ áp dụng cho dự báo thông thường.
- **Gợi ý đặt sân ngoài trời:** hiển thị “Không nên đặt” khi dự báo có dông, mưa lớn, băng hoặc tuyết, hoặc khi xác suất mưa cao nhất trong ngày đạt 70% trở lên. Đây là ngưỡng dùng trong ứng dụng và gợi ý tính theo ngày đã chọn.
- **Xác thực email và quên mật khẩu:** điền `SMTP_USER` bằng Gmail gửi thư và `SMTP_PASSWORD` bằng [mật khẩu ứng dụng Google](https://myaccount.google.com/apppasswords). Khách cần xác thực email hoặc số điện thoại trước khi đặt sân.
- **Thanh toán VietQR:** điền `PAYMENT_BANK_CODE`, `PAYMENT_ACCOUNT_NO` và `PAYMENT_ACCOUNT_NAME`.
- **Đăng nhập Google, SMS và webhook thanh toán:** cấu hình dịch vụ tương ứng và điền các biến trong `.env.example` nếu sử dụng. URI chuyển hướng Google trên máy là `http://127.0.0.1:5173/api/auth/google/callback`.

## Tạo tài khoản admin

Đăng ký một tài khoản bằng email, xác thực email, rồi chạy:

```bash
npm run admin:grant -- email@example.com
```

Thay `email@example.com` bằng email đã đăng ký, sau đó đăng nhập tại trang quản lý. Nếu database chưa có sân, admin có thể thêm sân trong khu quản lý.

## Giải đấu loại trực tiếp

- Trên trang khách, mở **Giải đấu** cạnh **Tìm sân** và **Lịch đặt**. Trưởng đội đăng nhập để gửi đơn và theo dõi trạng thái, lịch thi đấu và kết quả.
- Trên trang quản lý, chọn **Giải đấu** để mở giải tại sân được giao, duyệt đội, bốc thăm khi đủ số đội, xếp giờ và công bố. Giải 8 đội có 4 trận tứ kết, 2 trận bán kết và 1 trận chung kết.
- Khi công bố hoặc đổi lịch, hệ thống giữ khung 30 phút bằng cùng cơ chế chống trùng lịch đặt sân. Chủ sân xác nhận tỷ số sau khi hết giờ trận. Đội thắng tự động vào vòng tiếp theo và kết quả chung kết xác định đội vô địch.
