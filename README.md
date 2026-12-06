# Mân Đàn.FC — Web đặt sân thể thao

Mân Đàn.FC giúp người chơi tìm sân, xem lịch trống theo khung 30 phút, đặt hoặc hủy lịch. Chủ sân có thể quản lý sân, theo dõi lịch đặt và xem doanh thu dự kiến. Giao diện được xây dựng cho máy tính và điện thoại.

## Chức năng

- Đăng ký và đăng nhập bằng email hoặc số điện thoại kèm mật khẩu, hoặc đăng nhập Google sau khi cấu hình. Người chơi xác thực email hoặc số điện thoại một lần trước khi đặt sân.
- Tìm kiếm, lọc theo môn thể thao và khu vực, phân trang, xem chi tiết sân và lịch trống.
- Chọn một hoặc nhiều khung 30 phút, lưu lựa chọn trong giỏ, xác nhận đặt và gửi yêu cầu hủy lịch chưa bắt đầu. Lịch chỉ được hủy sau khi admin hoặc chủ sân xác nhận yêu cầu của khách.
- Sau khi đặt, chỉ admin có thể đổi ngày, sân con hoặc giờ của lịch đã xác nhận và chưa bắt đầu; khách và quản lý sân không có quyền đổi. Lịch chờ thanh toán cần được xác nhận trước khi đổi, lịch chờ duyệt hủy không thể đổi. Giá và trạng thái thanh toán của đơn được giữ nguyên.
- Giỏ của người đã đăng nhập được lưu trong MongoDB theo tài khoản; mã giữ chỗ được đối chiếu với đơn của chính tài khoản đó. Khách chưa đăng nhập có giỏ tạm trong tab hiện tại và có thể chuyển lựa chọn khi đăng nhập. Giỏ dùng chung của phiên bản cũ không được tự chuyển vì không xác định được chủ sở hữu; đơn giữ chỗ còn hạn vẫn được khôi phục từ cơ sở dữ liệu.
- Chủ sân thêm, sửa và ẩn sân của mình; xem lịch đặt và thống kê. Ẩn sân không xóa lịch sử đặt sân.
- Admin có cổng quản trị riêng để xem tài khoản, sân, lịch đặt và thay đổi trạng thái hiển thị sân. Phiên đăng nhập của người chơi và khu quản lý được lưu riêng.
- Admin có thể giao từng sân cho một tài khoản quản lý hoặc nhận sân về admin. Sau khi chuyển, quản lý mới xem lịch đặt, thông báo và doanh thu của sân; lịch sử được giữ lại và quản lý cũ không còn quyền với sân đó.
- Admin có thể xóa tài khoản chủ sân và chọn admin hiện tại hoặc một chủ sân khác tiếp nhận toàn bộ sân. Lịch đặt được giữ lại, phiên cũ bị vô hiệu và thông tin đăng nhập bị xóa; một bản ghi ẩn danh được giữ để không làm mất lịch sử.
- Chuông thông báo trong khu quản lý báo lịch đặt mới, khách báo chuyển khoản và yêu cầu hủy; chủ sân chỉ xem sân của mình, còn admin xem toàn hệ thống. Trạng thái đã đọc được lưu riêng cho từng tài khoản.
- Doanh thu dự kiến và số đã xác nhận thanh toán chỉ tính các lịch còn hiệu lực; lịch chờ duyệt hủy vẫn được tính đến khi duyệt. VietQR hỗ trợ xác nhận thủ công hoặc qua webhook. Hủy lịch không tự động hoàn tiền.

## Công nghệ

- **Frontend:** React, Vite, React Router, Context cho phiên đăng nhập, Redux Toolkit cho giỏ đặt sân, Tailwind CSS và Lucide icons.
- **Backend:** Node.js, Express REST API, Mongoose, MongoDB Atlas, JWT trong cookie `HttpOnly` và bcrypt.
- **Kiểm thử:** Node test runner, Supertest và MongoDB tạm thời dùng replica set để kiểm thử giao dịch.

## Mô hình dữ liệu

```text
users 1 ─── n courts 1 ─── n bookings n ─── 1 users
```

- `users`: tên, email, số điện thoại, mật khẩu đã băm, vai trò và giỏ tạm gắn với tài khoản.
- `courts`: chủ sân, tên, môn thể thao, địa chỉ, giá và giờ hoạt động.
- `bookings`: người đặt, sân, ngày, thời điểm bắt đầu, giá của 30 phút, trạng thái và các mốc tạo lịch, xác nhận thanh toán, yêu cầu hủy và xác nhận hủy.
- `bookingnotifications`: sự kiện đặt sân, báo thanh toán và yêu cầu hủy, cùng danh sách tài khoản quản lý đã đọc.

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

Trong Atlas, chọn cụm → **Connect → Drivers**, sao chép chuỗi kết nối và thay tên người dùng, mật khẩu database và tên database, ví dụ `man_dan`. Nếu đã có database, giữ nguyên tên database trong cấu hình hiện tại để tiếp tục sử dụng dữ liệu. Nếu mật khẩu có ký tự đặc biệt như `@`, `:`, `/`, cần mã hóa các ký tự đó trong URI. Cấu hình **Network Access** trong Atlas để máy chạy ứng dụng có quyền kết nối. Không đưa mật khẩu hoặc chuỗi kết nối lên Git hay gửi vào chat.

Có thể tạo một khóa ngẫu nhiên trên máy bằng lệnh sau, rồi lưu kết quả vào `JWT_SECRET` trong `.env`:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

### 3. Khởi động

```bash
npm run dev
```

Ứng dụng chạy hai cổng riêng: trang khách tại `http://127.0.0.1:5173` và trang quản lý tại `http://localhost:5175`. API chạy ở cổng `4000`; mỗi trang chuyển các yêu cầu `/api` tới API trong lúc phát triển. Hai tên máy `127.0.0.1` và `localhost` giúp trình duyệt tách cookie cục bộ.

Khi thay đổi `.env` hoặc mã trong thư mục `server`, dừng và chạy lại `npm run dev` để áp dụng. Phần giao diện vẫn tự cập nhật khi sửa mã.

- **Người chơi:** vào `http://127.0.0.1:5173/login` hoặc nhấn **Đăng nhập** ở trang chính.
- **Chủ sân và admin:** vào `http://localhost:5175/owner/login` hoặc chọn **Vào khu quản lý** ở màn hình đăng nhập của khách. Cổng quản lý chỉ đăng nhập bằng mật khẩu và có chức năng quên mật khẩu.
- **Thêm chủ sân:** chỉ admin có thể mở **Tài khoản → Thêm chủ sân**, nhập họ tên, email hoặc số điện thoại và mật khẩu ban đầu, sau đó cung cấp thông tin đăng nhập an toàn. Chủ sân chỉ quản lý sân thuộc tài khoản mình và sửa tài khoản của chính mình.
- **Giao sân:** admin vào **Danh sách sân → Giao quản lý**, chọn tài khoản quản lý và xác nhận **Giao sân**. Mỗi sân có một tài khoản quản lý được chỉ định; admin vẫn có quyền xem tất cả sân và doanh thu.
- **Quên mật khẩu:** chọn đúng cổng khách hoặc quản lý và nhập email. Để bảo vệ thông tin tài khoản, hệ thống luôn hiển thị thông báo chung; nếu không nhận được mã, hãy kiểm tra email, thư rác và cổng đang dùng.
- Admin không thể tự đăng ký vai trò quản trị qua website. Sau khi tạo tài khoản và xác thực email tại **Tài khoản**, chạy lệnh sau trong terminal để cấp quyền cho tài khoản đã xác thực:

```bash
npm run admin:grant -- quyetnh.ptit@gmail.com
```

Đăng nhập lại bằng email hoặc số điện thoại và mật khẩu tại cổng quản lý sau khi cấp quyền. Trước khi xác thực email lần đầu, cần cấu hình gửi email theo hướng dẫn dưới đây. Cổng khách vẫn hỗ trợ Google khi được cấu hình.

### Hai địa chỉ khi triển khai

Tạo hai ứng dụng triển khai riêng từ cùng mã nguồn và trỏ chúng tới cùng MongoDB Atlas. Cấu hình cả hai ứng dụng với cùng `MONGODB_URI` và `JWT_SECRET`, cùng các biến dịch vụ cần thiết. Đặt `VITE_CUSTOMER_ORIGIN` và `VITE_MANAGEMENT_ORIGIN` thành hai địa chỉ HTTPS khác nhau, không có đường dẫn; các biến `VITE_` được đưa vào mã giao diện nên chỉ dùng cho địa chỉ công khai.

- Ứng dụng khách: lệnh build `npm run build:customer`, thư mục đầu ra `dist`.
- Ứng dụng quản lý: lệnh build `npm run build:management`, thư mục đầu ra `dist-management`.

Mỗi ứng dụng cần định tuyến `/api` về backend của dự án. Khi dùng Vercel, tạo hai project từ cùng repository, thiết lập lệnh build và thư mục đầu ra tương ứng cho từng project. Trong Google Cloud chỉ cần khai báo callback của địa chỉ khách: `https://<dia-chi-khach>/api/auth/google/callback`; cổng quản lý không dùng Google. Chưa thể có hai địa chỉ công khai cho tới khi tạo và cấu hình hai ứng dụng triển khai này.

Để nạp hoặc cập nhật bộ 60 sân mẫu (đủ 5 môn thể thao tại Hà Nội, TP. Hồ Chí Minh, Đà Nẵng và Kiên Giang) vào MongoDB Atlas, chạy:

```bash
npm run seed
```

Lệnh tạo mới hoặc cập nhật các sân mẫu theo `seedKey` mà không làm trùng dữ liệu và không ghi đè sân do người dùng tự thêm. Toàn bộ sân mẫu sẽ được gán cho tài khoản quản trị viên/chủ sân có sẵn của bạn (hoặc chỉ định qua `SEED_OWNER_EMAIL` trong `.env`), không tạo tài khoản mẫu có mật khẩu mặc định.

### 4. Cấu hình xác thực email miễn phí để chạy thử

1. Bật **Xác minh 2 bước** cho tài khoản Google dùng để gửi email, sau đó mở [Mật khẩu ứng dụng Google](https://myaccount.google.com/apppasswords).
2. Tạo mật khẩu ứng dụng với tên gợi nhớ, ví dụ `Mân Đàn.FC`. Nếu đã tạo mật khẩu ứng dụng trước đó thì có thể tiếp tục dùng. Google có thể không cho tạo mật khẩu ứng dụng với một số tài khoản trường học, cơ quan hoặc tài khoản có thiết lập bảo mật đặc biệt.
3. Mở `.env` trên máy và điền `SMTP_USER` bằng địa chỉ Gmail dùng để gửi, `SMTP_PASSWORD` bằng mật khẩu ứng dụng vừa tạo. Đây không phải mật khẩu đăng nhập Gmail thông thường; không gửi mật khẩu ứng dụng vào chat hoặc đưa lên Git.
4. Khởi động lại `npm run dev`. Người dùng có thể nhận mã trong mục **Tài khoản** hoặc ngay trước khi xác nhận đặt sân. Mã có hiệu lực 10 phút.

Email xác thực có tên Mân Đàn.FC, logo, tiêu đề chuyển màu nhẹ và ảnh thác nước động được gửi kèm trong thư. Một số ứng dụng email có thể chỉ hiển thị ảnh tĩnh hoặc ẩn ảnh; mã vẫn có trong nội dung chữ.

Gmail giới hạn số thư gửi, nên cách này phù hợp cho bài tập và chạy thử; xem [giới hạn gửi của Gmail](https://support.google.com/mail/answer/22839?hl=vi).

### 5. Cấu hình nút đăng nhập Google

1. Mở [Google Cloud Console](https://console.cloud.google.com/), tạo hoặc chọn dự án. Vào **Google Auth Platform → Overview → Get started** nếu chưa thiết lập. Nhập tên ứng dụng `Mân Đàn.FC`, email hỗ trợ và email liên hệ, chọn đối tượng **External**, rồi hoàn tất. Bạn có thể cập nhật tên ở **Branding** và chọn `public/images/man-dan-icon.png` làm logo ứng dụng.
2. Ở **Google Auth Platform → Audience**, khi ứng dụng đang ở chế độ **Testing**, thêm các địa chỉ Gmail sẽ dùng thử vào **Test users**, ví dụ `quyetnh.ptit@gmail.com`.
3. Vào **Google Auth Platform → Clients → Create client**, chọn **Web application**. Thêm `http://127.0.0.1:5173` vào **Authorized JavaScript origins** và `http://127.0.0.1:5173/api/auth/google/callback` vào **Authorized redirect URIs**, sau đó tạo client.
4. Sao chép **Client ID** và **Client secret** do Google cung cấp vào các dòng `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong tệp `.env` trên máy. Giữ `GOOGLE_REDIRECT_URI=http://127.0.0.1:5173/api/auth/google/callback` đúng với địa chỉ đã khai báo và giữ nguyên các cấu hình khác.
5. Khởi động lại `npm run dev` rồi mở `http://127.0.0.1:5173/login` để thử nút Google. Nếu địa chỉ đã được đăng ký bằng mật khẩu, hãy đăng nhập và xác thực email của tài khoản trước khi dùng Google với cùng địa chỉ. Việc liên kết tự động chỉ thực hiện khi Google có thẩm quyền xác thực địa chỉ đó (Gmail hoặc tài khoản Workspace).

Nếu chạy `npm run build` rồi `npm start` ở cổng 4000, phải khai báo thêm callback `http://127.0.0.1:4000/api/auth/google/callback` ở Google và đổi `GOOGLE_REDIRECT_URI` tương ứng. Tên miền triển khai công khai cũng cần được khai báo riêng trong Google Cloud.

Khi chưa cấu hình, nút Google được hiển thị ở trạng thái chưa hoạt động. Không đưa client secret vào Git hoặc gửi trong chat. Hướng dẫn chính thức: [Google OAuth cho ứng dụng web](https://developers.google.com/identity/protocols/oauth2/web-server).

### 6. Cấu hình SMS tùy chọn

Tạo tài khoản [Twilio Verify](https://www.twilio.com/docs/verify/quickstarts), tạo Verify Service, rồi điền `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` và `TWILIO_VERIFY_SERVICE_SID` trong `.env`. Khởi động lại ứng dụng. Bản dùng thử chỉ gửi được đến số đã xác minh trong Twilio và có giới hạn thời gian, số lượng; muốn phục vụ số điện thoại bất kỳ thường cần nâng cấp và có chi phí. Khi chưa cấu hình, tài khoản đăng ký bằng số điện thoại không thể nhận mã hoặc đặt sân.

### 7. Cấu hình VietQR động & Tự động xác nhận thanh toán (Casso / SePay)

1. Mở `.env` trên máy và điền thông tin tài khoản nhận thanh toán (không lưu trực tiếp vào mã nguồn frontend):
   - `PAYMENT_BANK_CODE`: mã ngân hàng (ví dụ `MB`, `VCB`, `TCB`, `BIDV`, `ACB` hoặc mã BIN 6 số).
   - `PAYMENT_BANK_NAME`: tên hiển thị ngân hàng (tùy chọn, tự suy ra từ mã ngân hàng).
   - `PAYMENT_ACCOUNT_NO`: số tài khoản ngân hàng nhận tiền.
   - `PAYMENT_ACCOUNT_NAME`: tên chủ tài khoản hiển thị trên hộp thanh toán.
   - `PAYMENT_WEBHOOK_SECRET`: mã bí mật xác thực webhook — dùng **Secret/Checksum Key** của Casso Webhook V2 (`X-Casso-Signature`), **Secure Token** của Casso V1 (`secure-token`), hoặc **API Key** của SePay (`Authorization: Apikey`).
2. Trỏ URL webhook về `https://<domain>/api/payments/webhook`. Hệ thống giữ chỗ trong giỏ **30 phút** và hỗ trợ 2 hướng xác nhận song song: webhook tự đối chiếu mã đơn `MD-XXXXXX` + đủ 100% số tiền, hoặc khách bấm *"Tôi đã chuyển khoản đủ"* để **Admin / Chủ sân** xác nhận thủ công sang **Đã thanh toán** rồi chuyển sang **Lịch đặt**. Khi khách gửi yêu cầu hủy giữ chỗ còn hạn, lịch được giữ cho đến khi quản lý xác nhận hủy.

### 8. Kiểm thử và bản dựng

```bash
npm test
npm run test:e2e
npm run test:cart
npm run build
npm start
```

Lệnh kiểm thử tạo MongoDB tạm thời độc lập, không sử dụng dữ liệu Atlas. Các dịch vụ gửi mã và Google được giả lập riêng trong kiểm thử tự động; cần cấu hình và thử với tài khoản thật để xác nhận dịch vụ ngoài hoạt động. Lần chạy đầu có thể cần tải chương trình MongoDB vào thư mục `.qa/mongodb-binaries`, nên cần mạng và dung lượng trống. Kiểm thử giao diện cần Chrome hoặc Edge; nếu không có, cài Chromium bằng `npx playwright install chromium`. `npm start` phục vụ bản khách trong `dist` và API cùng một cổng; để dùng cả hai cổng trên máy, chạy `npm run dev`. Khi triển khai công khai, cấu hình `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` và các biến dịch vụ cần dùng trong môi trường của dịch vụ lưu trữ.

## API chính

| Nhóm | Endpoint |
| --- | --- |
| Tài khoản | `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/verification/send`, `POST /api/auth/verification/check` |
| Giỏ hàng | `GET/PUT/DELETE /api/cart` (chỉ thao tác giỏ của tài khoản khách đang đăng nhập) |
| Sân | `GET/POST /api/courts`, `GET/PUT/DELETE /api/courts/:id`, `GET /api/courts/:id/availability?date=YYYY-MM-DD` |
| Đặt sân | `POST /api/bookings`, `GET /api/bookings/mine`, `PATCH /api/bookings/:id/cancel` |
| Đổi giờ bởi admin | `PUT /api/admin/bookings/:id` (chỉ admin, giữ nguyên số tiền của lịch đã đặt) |
| Thông báo quản lý | `GET /api/management/notifications`, `GET /api/management/notifications/stream`, `PATCH /api/management/notifications/:id/read`, `PATCH /api/management/notifications/read-all` |
| Chủ sân | `GET /api/owner/courts`, `GET /api/owner/bookings`, `GET /api/owner/stats`, `PATCH /api/owner/bookings/:id/cancel` (xác nhận yêu cầu hủy) |
| Admin | `GET /api/admin/overview`, `GET /api/admin/courts`, `PATCH /api/admin/courts/:id/status`, `PATCH /api/admin/courts/:id/manager` (giao sân), `GET/POST /api/admin/users`, `GET /api/admin/owners`, `DELETE /api/admin/users/:id` (xóa chủ sân và bàn giao sân), `GET /api/admin/bookings`, `PATCH /api/admin/bookings/:id/cancel` (xác nhận yêu cầu hủy) |

API kiểm tra vai trò và quyền sở hữu ở phía server. Giới hạn đăng nhập hiện dùng bộ nhớ tiến trình; khi triển khai nhiều phiên bản cần bổ sung cơ chế giới hạn dùng chung hoặc cấu hình bảo vệ ở nền tảng lưu trữ.

## Thiết kế

- [Bảng màu và thành phần trong Figma](https://www.figma.com/design/7sRenWLL0rlbDNlmL9umNI)
- [Hướng dẫn nhận diện trong Canva](https://canva.link/t3iuqctci4vi3zd)

Cảnh thác nước trên phần giới thiệu là hình ảnh minh họa, không đại diện cho một sân cụ thể. Sân chưa có hình được hiển thị bằng hình đồ họa có chú thích.

Video thác nước minh họa: [Mehmet Ali Turan trên Pexels](https://www.pexels.com/video/waterfalls-in-the-forest-8832066/), sử dụng theo [giấy phép Pexels](https://www.pexels.com/license/).
