# Sân Nhà — Web đặt sân thể thao

Sân Nhà giúp người chơi tìm sân, xem lịch trống theo khung 30 phút, đặt hoặc hủy lịch. Chủ sân có thể quản lý sân, theo dõi lịch đặt và xem doanh thu dự kiến. Giao diện được xây dựng cho máy tính và điện thoại.

## Chức năng

- Đăng ký, đăng nhập, đăng xuất và cập nhật thông tin tài khoản; tài khoản có thể là người chơi hoặc chủ sân.
- Tìm kiếm, lọc theo môn thể thao và khu vực, phân trang, xem chi tiết sân và lịch trống.
- Chọn một hoặc nhiều khung 30 phút, lưu lựa chọn trong giỏ, xác nhận đặt, đổi giờ và hủy lịch chưa bắt đầu.
- Chủ sân thêm, sửa và ẩn sân của mình; xem lịch đặt và thống kê. Ẩn sân không xóa lịch sử đặt sân.
- Doanh thu hiển thị là **doanh thu dự kiến của các lịch đã xác nhận**, chưa phản ánh việc thu tiền. Ứng dụng không tích hợp thanh toán trực tuyến.

## Công nghệ

- **Frontend:** React, Vite, React Router, Context cho phiên đăng nhập, Redux Toolkit cho giỏ đặt sân, Tailwind CSS và Lucide icons.
- **Backend:** Node.js, Express REST API, Mongoose, MongoDB Atlas, JWT trong cookie `HttpOnly` và bcrypt.
- **Kiểm thử:** Node test runner, Supertest và MongoDB tạm thời dùng replica set để kiểm thử giao dịch.

## Mô hình dữ liệu

```text
users 1 ─── n courts 1 ─── n bookings n ─── 1 users
```

- `users`: tên, email, số điện thoại, mật khẩu đã băm và vai trò.
- `courts`: chủ sân, tên, môn thể thao, địa chỉ, giá và giờ hoạt động.
- `bookings`: người đặt, sân, ngày, thời điểm bắt đầu, giá của 30 phút và trạng thái.

Mỗi khung 30 phút là một bản ghi đặt sân. Chỉ mục duy nhất trên sân, ngày và giờ của lịch đã xác nhận ngăn đặt trùng; nhiều khung được lưu trong một giao dịch, nên nếu một khung không còn trống thì cả yêu cầu sẽ không được ghi. MongoDB Atlas hỗ trợ giao dịch; nếu dùng MongoDB tự cài, cần chạy dưới dạng replica set.

## Chạy trên máy

### Xem thử ngay, chưa cần Atlas

Sau khi cài thư viện bằng `npm install`, chạy:

```bash
npm run demo
```

Mở `http://127.0.0.1:5173`. Bản thử sử dụng MongoDB tạm thời và ba sân minh họa; dữ liệu sẽ bị xóa khi dừng. Để xem chức năng chủ sân, đăng nhập tài khoản mẫu `owner@demo.local` với mật khẩu `password123`. Tài khoản này chỉ tồn tại trong bản xem thử, không được tạo trên Atlas.

### 1. Yêu cầu

- Node.js **22.12 trở lên** và npm.
- Một cụm MongoDB Atlas, tài khoản database và quyền kết nối tới cụm đó.

### 2. Cấu hình

Trong thư mục dự án, cài thư viện:

```bash
npm install
```

Tạo tệp `.env` từ `.env.example` nếu chưa có. Điền `MONGODB_URI` bằng chuỗi kết nối Atlas và đặt `JWT_SECRET` là chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Tệp `.env` đã được thêm vào `.gitignore`.

Trong Atlas, chọn cụm → **Connect → Drivers**, sao chép chuỗi kết nối và thay tên người dùng, mật khẩu database và tên database, ví dụ `san_nha`. Nếu mật khẩu có ký tự đặc biệt như `@`, `:`, `/`, cần mã hóa các ký tự đó trong URI. Cấu hình **Network Access** trong Atlas để máy chạy ứng dụng có quyền kết nối. Không đưa mật khẩu hoặc chuỗi kết nối lên Git hay gửi vào chat.

Có thể tạo một khóa ngẫu nhiên trên máy bằng lệnh sau, rồi lưu kết quả vào `JWT_SECRET` trong `.env`:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

### 3. Khởi động

```bash
npm run dev
```

Mở địa chỉ Vite được hiển thị trong terminal, mặc định là `http://127.0.0.1:5173`. API chạy ở cổng `4000`; Vite chuyển các yêu cầu `/api` sang API trong lúc phát triển.

Tạo tài khoản **Quản lý sân** tại trang đăng ký, sau đó thêm sân trong mục **Quản lý sân**. Muốn có dữ liệu minh họa, sau khi tạo tài khoản chủ sân có thể chạy:

```bash
npm run seed -- email-chu-san@example.com
```

Lệnh này chỉ thêm tối đa ba sân **mẫu**, với địa chỉ và thông tin minh họa; nó không xóa hoặc ghi đè sân đã có. Chủ sân có thể chỉnh sửa hoặc ẩn các sân mẫu sau đó.

### 4. Kiểm thử và bản dựng

```bash
npm test
npm run test:e2e
npm run build
npm start
```

Lệnh kiểm thử tạo MongoDB tạm thời độc lập, không sử dụng dữ liệu Atlas. Lần chạy đầu có thể cần tải chương trình MongoDB vào thư mục `.qa/mongodb-binaries`, nên cần mạng và dung lượng trống. Kiểm thử giao diện cần Chrome hoặc Edge; nếu không có, cài Chromium bằng `npx playwright install chromium`. `npm start` phục vụ bản dựng trong `dist` và API cùng một cổng; hãy chạy `npm run build` trước. Khi triển khai công khai, cấu hình `NODE_ENV=production`, `MONGODB_URI` và `JWT_SECRET` trong biến môi trường của dịch vụ lưu trữ.

## API chính

| Nhóm | Endpoint |
| --- | --- |
| Tài khoản | `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `POST /api/auth/logout` |
| Sân | `GET/POST /api/courts`, `GET/PUT/DELETE /api/courts/:id`, `GET /api/courts/:id/availability?date=YYYY-MM-DD` |
| Đặt sân | `POST /api/bookings`, `GET /api/bookings/mine`, `PUT /api/bookings/:id`, `PATCH /api/bookings/:id/cancel` |
| Chủ sân | `GET /api/owner/courts`, `GET /api/owner/bookings`, `GET /api/owner/stats` |

API kiểm tra vai trò và quyền sở hữu ở phía server. Giới hạn đăng nhập hiện dùng bộ nhớ tiến trình; khi triển khai nhiều phiên bản cần bổ sung cơ chế giới hạn dùng chung hoặc cấu hình bảo vệ ở nền tảng lưu trữ.

## Thiết kế

- [Bảng màu và thành phần trong Figma](https://www.figma.com/design/7sRenWLL0rlbDNlmL9umNI)
- [Hướng dẫn nhận diện trong Canva](https://canva.link/t3iuqctci4vi3zd)

Ảnh sân trong dự án là ảnh được tạo để minh họa giao diện, không phải ảnh xác minh của các sân thực tế.
