# Sân Nhà — Web đặt sân thể thao

Sân Nhà giúp người chơi tìm sân, xem lịch trống theo khung 30 phút, đặt hoặc hủy lịch. Chủ sân có thể quản lý sân, theo dõi lịch đặt và xem doanh thu dự kiến. Giao diện được xây dựng cho máy tính và điện thoại.

## Chức năng

- Đăng ký, đăng nhập, đăng xuất và cập nhật thông tin tài khoản; tài khoản có thể là người chơi hoặc chủ sân.
- Tìm kiếm, lọc theo môn thể thao và khu vực, phân trang, xem chi tiết sân và lịch trống.
- Chọn một hoặc nhiều khung 30 phút, lưu lựa chọn trong giỏ, xác nhận đặt, đổi giờ và hủy lịch chưa bắt đầu.
- Chủ sân thêm, sửa và ẩn sân của mình; xem lịch đặt và thống kê. Ẩn sân không xóa lịch sử đặt sân.
- Sân từ ALOBO được lưu trong Atlas cùng nguồn tham khảo. Vì lịch và giá chưa được đồng bộ, người dùng kiểm tra và đặt các sân này trên ALOBO.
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

Tạo tài khoản **Quản lý sân** tại trang đăng ký, sau đó thêm sân trong mục **Quản lý sân**. Để cập nhật danh sách sân được công bố trong bài viết chính thức của ALOBO, chạy:

```bash
npm run import:alobo
```

Lệnh đọc thông tin công khai từ [bài viết ALOBO](https://www.alobo.vn/cach-dat-san-cau-long-online-vo-cung-don-gian-qua-ung-dung-alobo/), [danh sách sân cầu lông](https://www.alobo.vn/dia-diem-dat-san-cau-long-ha-noi/), [sân pickleball Hà Nội](https://www.alobo.vn/san-pickleball-o-ha-noi-dang-de-trai-nghiem/), [các sân Kiên Giang](https://www.alobo.vn/8-san-cau-long-pickleball-kien-giang-ma-dan-the-thao-nen-biet/) và [sân bóng Huyền Anh 2](https://www.alobo.vn/cung-alobo-kham-pha-san-bong-huyen-anh-2/). Dữ liệu được lưu vào MongoDB và có thể nhập lại mà không tạo bản trùng. Một số sân có thêm giờ hoạt động, số liên hệ, hình ảnh và liên kết đặt sân do ALOBO công bố. Sân do người dùng tự thêm không bị ghi đè. Danh sách này không phải danh mục đầy đủ hoặc đồng bộ theo thời gian thực; thông tin có thể thay đổi. Với sân ALOBO, hãy kiểm tra giá, giờ trống và đặt lịch trên ALOBO.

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

Ảnh trên phần giới thiệu là ảnh minh họa, không đại diện cho một sân cụ thể. Hình trên một số sân được liên kết từ bài giới thiệu của ALOBO; sân chưa có hình được hiển thị bằng hình đồ họa có chú thích.
