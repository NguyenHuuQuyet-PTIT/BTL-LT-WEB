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

#### Chatbot AI

1. Trong `.env` ở thư mục dự án, điền `OPENAI_API_KEY` bằng khóa của project OpenAI API có hạn mức sử dụng. `OPENAI_MODEL` mặc định là `gpt-6-luna`. Nếu đổi model, chọn model hỗ trợ Responses API và có trong quyền truy cập của project. Khóa chỉ dùng ở backend. [Trang quản lý API key](https://platform.openai.com/api-keys) · [GPT-6 Luna trong OpenAI Docs](https://developers.openai.com/api/docs/models/gpt-6-luna)
2. Chạy `npm run dev` hoặc khởi động lại nếu đang chạy. Mở [trang khách](http://127.0.0.1:5173), bấm **Hỗ trợ** ở góc phải dưới và gửi thử “Làm sao để đặt sân?”. Trên trang chi tiết sân, thử hỏi thêm “Sân này ở đâu?”. Khách có thể dùng chat trước khi đăng nhập.
3. Để thử lỗi cấu hình, đặt `OPENAI_API_KEY=` rồi khởi động lại. Widget sẽ báo chatbot chưa được cấu hình và giữ nội dung người dùng vừa nhập. Nếu gặp lỗi xác thực, model hoặc hạn mức khi đã điền khóa, kiểm tra lại project OpenAI, quyền truy cập model và hạn mức trước khi khởi động lại. [Mã lỗi trong OpenAI Docs](https://developers.openai.com/api/docs/guides/error-codes)

Trợ lý quản lý dùng `MANAGEMENT_OPENAI_API_KEY` riêng và `MANAGEMENT_OPENAI_MODEL=gpt-6-luna` trong `.env` của backend. Tạo khóa tại [OpenAI API keys](https://platform.openai.com/api-keys), kiểm tra hạn mức của project API và đặt ngân sách ở [trang giới hạn](https://platform.openai.com/settings/organization/limits). Không đưa khóa vào Git hay giao diện. Trên Vercel, thêm hai biến này vào môi trường Production của dự án quản lý và triển khai lại. Nếu thiếu khóa hoặc không có quyền dùng model, trợ lý quản lý sẽ báo lỗi và không dùng khóa của khách.

Chat gửi câu hỏi và một phần lịch sử gần đây tới OpenAI. Tránh gửi mật khẩu, OTP, API key và thông tin thanh toán.

Chạy `node --test test-chatbot` hoặc `node --test server/tests/assistant.test.js` để kiểm tra API chat với OpenAI giả lập. Bài kiểm thử này chạy được khi chưa cấu hình Atlas hoặc OpenAI.

## Chạy dự án

Để nạp danh mục sân, tạo tài khoản admin hoặc chủ sân trước. Chạy `node scripts/import-court-directory.js` để xem trước, sau đó thêm `--apply` để ghi vào MongoDB. Ảnh được lưu trên website. Với sân đã mở lịch, khách chọn khung 30 phút và thanh toán bằng VietQR. Hệ thống giữ chỗ tối đa 15 phút và xác nhận khi SePay đối soát đúng số tiền. Quản trị viên quản lý thời hạn, mức giảm và giới hạn sử dụng trong mục **Mã giảm giá**.

Khách hủy đơn chưa thanh toán thì các khung giờ mở lại ngay. Lịch đã thanh toán vẫn góp vào doanh thu trong lúc chờ quản trị viên hoặc chủ sân xác nhận hủy. Khoản chuyển đến sau khi giữ chỗ đã hủy sẽ hiện thông báo đối soát trong khu quản lý.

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
- **Ủng hộ dự án:** dùng cùng tài khoản VietQR và `PAYMENT_WEBHOOK_SECRET`. Trong SePay, chọn giao dịch tiền vào của tài khoản này và để trống bộ lọc tiền tố cho webhook trang khách.
- **Đăng nhập Google:** điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` và cấu hình SMTP ở trên để gửi thư xác nhận một lần. URI chuyển hướng trên máy là `http://127.0.0.1:5173/api/auth/google/callback`.
- **SMS và webhook thanh toán:** cấu hình dịch vụ tương ứng và điền các biến trong `.env.example` nếu sử dụng.

## Tạo tài khoản admin

Đăng ký một tài khoản bằng email, xác thực email, rồi chạy:

```bash
npm run admin:grant -- email@example.com
```

Thay `email@example.com` bằng email đã đăng ký, sau đó đăng nhập tại trang quản lý. Nếu database chưa có sân, admin có thể thêm sân trong khu quản lý.
