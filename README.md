# Mân Đàn.FC

Ứng dụng đặt sân thể thao với hai cổng dành cho khách và quản lý sân.

## Chạy trên máy

Cần Node.js **22.12 trở lên**, npm và MongoDB Atlas.

1. Chạy `npm ci` trong thư mục dự án.
2. Nếu chưa có `.env`, sao chép [`.env.example`](.env.example) thành `.env`. Dùng `Copy-Item .env.example .env` trên Windows hoặc `cp .env.example .env` trên macOS và Linux.
3. Điền `MONGODB_URI` theo chuỗi kết nối Atlas và cho phép IP của máy trong **Network Access**. Đặt `JWT_SECRET` thành một chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Giữ `PORT=4000` và để trống hai biến `VITE_CUSTOMER_ORIGIN`, `VITE_MANAGEMENT_ORIGIN` khi chạy trên máy.
4. Chạy `npm run dev`.

| Cổng | Địa chỉ |
| --- | --- |
| Khách | [127.0.0.1:5173](http://127.0.0.1:5173) |
| Quản lý | [localhost:5175/owner/login](http://localhost:5175/owner/login) |
| Kiểm tra API | [127.0.0.1:4000/api/health](http://127.0.0.1:4000/api/health) |

## Thiết lập thêm

- **Admin đầu tiên.** Đăng ký và xác thực email, rồi chạy `npm run admin:grant -- email@example.com` với email đã đăng ký.
- **Danh mục sân.** Chạy `node scripts/import-court-directory.js` để xem trước. Thêm `--apply` để nhập vào database.
- **Email, Google, AI và VietQR.** Điền nhóm biến tương ứng trong `.env.example` vào `.env` rồi khởi động lại. Giữ `.env` trên máy.

Dự báo sử dụng dữ liệu [Open-Meteo](https://open-meteo.com/) theo giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
