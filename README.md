# Mân Đàn.FC

Ứng dụng đặt và quản lý sân thể thao.

## Chạy trên máy

Cần **Node.js 22.12 trở lên**, npm và MongoDB Atlas.

1. Cài thư viện bằng `npm ci`.
2. Nếu chưa có `.env`, sao chép từ tệp mẫu. Điền chuỗi kết nối `MONGODB_URI` và đặt `JWT_SECRET` ngẫu nhiên dài ít nhất 32 ký tự. Thêm IP của máy trong **Network Access** trên Atlas. [Tệp `.env.example`](.env.example)
3. Chạy `npm run dev`.

- [Trang khách](http://127.0.0.1:5173)
- [Trang quản lý](http://localhost:5175/owner/login)

Để tạo quản trị viên đầu tiên, đăng ký và xác thực email, rồi chạy `npm run admin:grant -- email@example.com` với email đó.

[Bản quyền](LICENSE)
