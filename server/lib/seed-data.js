import { Court } from "../models/Court.js";
import { User } from "../models/User.js";
import { buildSlots } from "./slots.js";
import venueCatalog from "../data/venue-catalog.json" with { type: "json" };

const LEGACY_DEMO_EMAILS = [
  "owner-hn@mandan.fc",
  "owner-hcm@mandan.fc",
  "owner-dn@mandan.fc",
  "owner-kg@mandan.fc",
];

const IMAGES_BY_SPORT = {
  "Cầu lông": ["/images/courts/badminton-1.jpg", "/images/courts/badminton-2.jpg", "/images/court-badminton.jpg"],
  "Pickleball": ["/images/courts/pickleball-1.jpg", "/images/courts/pickleball-2.jpg", "/images/court-pickleball.jpg"],
  "Bóng đá": ["/images/courts/football-1.jpg", "/images/courts/football-2.jpg"],
  "Tennis": ["/images/courts/tennis-1.jpg", "/images/courts/tennis-2.jpg", "/images/court-hero.jpg"],
  "Bóng rổ": ["/images/courts/basketball-1.jpg", "/images/courts/basketball-2.jpg"],
};

const SEED_ITEMS = [
  // === 43 địa điểm thực tế (đã chuẩn hóa sạch tên, địa chỉ, quận, giờ mở cửa, giá tham khảo) ===
  { legacyName: "Sân cầu lông Tiểu Vương Quốc", name: "Sân cầu lông Tiểu Vương Quốc", sport: "Cầu lông", city: "Hà Nội", district: "Long Biên", address: "Cuối ngách 94/89 phố Thượng Thanh, Việt Hưng", pricePerHour: 110000, openMinute: 300, closeMinute: 1440, contactPhone: "034 657 4439" },
  { legacyName: "Sân cầu lông TDT", name: "Sân cầu lông TDT", sport: "Cầu lông", city: "Hà Nội", district: "Thanh Xuân", address: "314 phố Bùi Xương Trạch, Khương Đình", pricePerHour: 110000, openMinute: 300, closeMinute: 1440, contactPhone: "0989 787 161" },
  { legacyName: "Sân Cầu Lông Đĩnh Lệ – Long Biên", name: "Sân Cầu Lông Đĩnh Lệ – Long Biên", sport: "Cầu lông", city: "Hà Nội", district: "Long Biên", address: "Đường Hồng Tiến, Ngọc Thụy", pricePerHour: 100000, openMinute: 300, closeMinute: 1440, contactPhone: "0977 199 737" },
  { legacyName: "Sân cầu lông nhà thi đấu Gia Lâm", name: "Sân cầu lông Nhà thi đấu Gia Lâm", sport: "Cầu lông", city: "Hà Nội", district: "Gia Lâm", address: "437 đường Nguyễn Đức Thuận, Trâu Quỳ", pricePerHour: 100000, openMinute: 330, closeMinute: 1320, contactPhone: "0977 199 737" },
  { legacyName: "Sân cầu lông Phúc Long – 76 An", name: "Sân cầu lông Phúc Long – 76 An Dương", sport: "Cầu lông", city: "Hà Nội", district: "Tây Hồ", address: "Số 9A ngõ 76 ngách 35 An Dương, Yên Phụ", pricePerHour: 120000, openMinute: 300, closeMinute: 1440, contactPhone: "0364 059 999" },
  { legacyName: "Sân cầu Swin (Học viện Chính trị)", name: "Sân cầu Swin – Học viện Chính trị", sport: "Cầu lông", city: "Hà Nội", district: "Hà Đông", address: "Khu Dịch vụ Dọc Bún 1, La Khê", pricePerHour: 100000, openMinute: 300, closeMinute: 1290, contactPhone: "0388 581 833" },
  { legacyName: "TTBC Center", name: "TTBC Center – Hoài Đức", sport: "Cầu lông", city: "Hà Nội", district: "Hoài Đức", address: "Ô 2 lô 3 cụm CN Lai Xá, Kim Chung", pricePerHour: 90000, openMinute: 300, closeMinute: 1440, contactPhone: "0328 969 243" },
  { legacyName: "Sân cầu lông Minh Anh", name: "Sân cầu lông Minh Anh", sport: "Cầu lông", city: "Hà Nội", district: "Bắc Từ Liêm", address: "Số 392 đường Bờ Tây Sông Nhuệ, Cổ Nhuế 2", pricePerHour: 100000, openMinute: 300, closeMinute: 1440, contactPhone: "0979 333 386" },
  { legacyName: "Sân cầu lông Cảnh Hồ (173B Trường Chinh)", name: "Sân cầu lông Cảnh Hồ – 173B Trường Chinh", sport: "Cầu lông", city: "Hà Nội", district: "Thanh Xuân", address: "173B đường Trường Chinh, Khương Mai", pricePerHour: 130000, openMinute: 300, closeMinute: 1440, contactPhone: "0942 938 558" },
  { legacyName: "Sân cầu lông Châu Sa – Tôn Thất Tùng (Đống Đa)", name: "Sân cầu lông Châu Sa – Tôn Thất Tùng", sport: "Cầu lông", city: "Hà Nội", district: "Đống Đa", address: "Số 10 Tôn Thất Tùng, Khương Thượng", pricePerHour: 130000, openMinute: 300, closeMinute: 1410, contactPhone: "0985 814 427" },
  { legacyName: "Sân cầu lông Mỹ Đình", name: "Sân cầu lông Mỹ Đình", sport: "Cầu lông", city: "Hà Nội", district: "Nam Từ Liêm", address: "Khu đô thị Mỹ Đình 1, Cầu Diễn", pricePerHour: 120000, openMinute: 300, closeMinute: 1380, contactPhone: "0886 900 111" },
  { legacyName: "Sân cầu lông Trần Bình", name: "Sân cầu lông Trần Bình", sport: "Cầu lông", city: "Hà Nội", district: "Nam Từ Liêm", address: "Số 1 phố Trần Bình, Mỹ Đình 2", pricePerHour: 120000, openMinute: 330, closeMinute: 1380, contactPhone: "0866 866 368" },
  { legacyName: "Sân cầu lông Phúc Long – 27 Lê Văn Lương", name: "Sân cầu lông Phúc Long – 27 Lê Văn Lương", sport: "Cầu lông", city: "Hà Nội", district: "Thanh Xuân", address: "Số 6 ngõ 27 Lê Văn Lương, Nhân Chính", pricePerHour: 140000, openMinute: 300, closeMinute: 1440, contactPhone: "0866 866 368" },
  { legacyName: "Trung Tâm TDTT Sân Cầu Lông 521 Minh Khai", name: "Trung tâm TDTT Cầu lông 521 Minh Khai", sport: "Cầu lông", city: "Hà Nội", district: "Hai Bà Trưng", address: "521 phố Minh Khai, Vĩnh Tuy", pricePerHour: 130000, openMinute: 300, closeMinute: 1440, contactPhone: "0936 129 898" },
  { legacyName: "Sân cầu lông Hùng Hải Sport", name: "Sân cầu lông Hùng Hải Sport", sport: "Cầu lông", city: "Hà Nội", district: "Long Biên", address: "Phố Nguyễn Thế Rục, Ngọc Thụy", pricePerHour: 110000, openMinute: 300, closeMinute: 1440, contactPhone: "0979 438 834" },
  { legacyName: "POOC Badminton & Pickleball", name: "POOC Badminton & Pickleball", sport: "Cầu lông", city: "Kiên Giang", district: "Hòn Đất", address: "Trung tâm thị trấn Hòn Đất, Hòn Đất", pricePerHour: 80000, openMinute: 300, closeMinute: 1320, contactPhone: "0918 400 101" },
  { legacyName: "P&T Tennis & Pickleball", name: "P&T Tennis & Pickleball", sport: "Tennis", city: "Kiên Giang", district: "Rạch Giá", address: "1081H Lâm Quang Kỳ, An Hòa", pricePerHour: 160000, openMinute: 300, closeMinute: 1320, contactPhone: "0918 400 102" },
  { legacyName: "DOP Pickleball – Sân Pickleball Kiên Giang", name: "DOP Pickleball Rạch Giá", sport: "Pickleball", city: "Kiên Giang", district: "Rạch Giá", address: "608A Lâm Quang Kỳ, phường An Hòa", pricePerHour: 120000, openMinute: 360, closeMinute: 1380, contactPhone: "0918 400 103" },
  { legacyName: "Pickleball Student Village", name: "Pickleball Student Village", sport: "Pickleball", city: "Hà Nội", district: "Thanh Xuân", address: "79 Ngụy Như Kon Tum, Làng SV Hacinco", pricePerHour: 160000, openMinute: 360, closeMinute: 1320, contactPhone: "0965 118 357" },
  { legacyName: "Pickleball Sunfower Arena – Cụm 18 sân lớn nhất khu vực Mỹ Đình", name: "Pickleball Sunflower Arena – Mỹ Đình", sport: "Pickleball", city: "Hà Nội", district: "Nam Từ Liêm", address: "Số 6 Hoàng Trọng Mậu, Mỹ Đình", pricePerHour: 180000, openMinute: 300, closeMinute: 1380, contactPhone: "0972 914 307" },
  { legacyName: "Stamina Pickleball 106 Hoàng Quốc Việt", name: "Stamina Pickleball – 106 Hoàng Quốc Việt", sport: "Pickleball", city: "Hà Nội", district: "Cầu Giấy", address: "106 Hoàng Quốc Việt, Nghĩa Đô", pricePerHour: 180000, openMinute: 300, closeMinute: 1380, contactPhone: "0944 886 660" },
  { legacyName: "Lyson Pickleball", name: "Lyson Pickleball – Long Biên", sport: "Pickleball", city: "Hà Nội", district: "Long Biên", address: "Ô đất A.3/CCTP3, ngã ba Lý Sơn – Khai Sơn", pricePerHour: 150000, openMinute: 300, closeMinute: 1440, contactPhone: "0796 392 233" },
  { legacyName: "Đảo Sen Pickleball", name: "Đảo Sen Pickleball", sport: "Pickleball", city: "Hà Nội", district: "Long Biên", address: "125 phố Nguyễn Sơn, Ngọc Lâm", pricePerHour: 160000, openMinute: 300, closeMinute: 1440, contactPhone: "0825 815 815" },
  { legacyName: "Pickleball Water Tower", name: "Pickleball Water Tower", sport: "Pickleball", city: "Hà Nội", district: "Long Biên", address: "551 Nguyễn Văn Cừ, Ngọc Lâm", pricePerHour: 150000, openMinute: 300, closeMinute: 1440, contactPhone: "0936 283 388" },
  { legacyName: "Mỹ Đình Pickleball Club", name: "Mỹ Đình Pickleball Club", sport: "Pickleball", city: "Hà Nội", district: "Nam Từ Liêm", address: "68 Nguyễn Hoàng, Mỹ Đình", pricePerHour: 170000, openMinute: 300, closeMinute: 1440, contactPhone: "0989 552 884" },
  { legacyName: "TukTuk Pickleball", name: "TukTuk Pickleball – Yên Xá", sport: "Pickleball", city: "Hà Nội", district: "Thanh Trì", address: "Khu vực Chợ Yên Xá, Tân Triều", pricePerHour: 130000, openMinute: 300, closeMinute: 1440, contactPhone: "0984 396 613" },
  { legacyName: "Sân bóng Huyền Anh 2", name: "Sân bóng đá Huyền Anh 2", sport: "Bóng đá", city: "Hà Nội", district: "Thanh Trì", address: "88 đường Phạm Tu, Thanh Liệt", pricePerHour: 450000, openMinute: 330, closeMinute: 1380, contactPhone: "0865 658 675" },
  { legacyName: "Pickleball 287 ARENA", name: "Pickleball 287 Arena Phú Quốc", sport: "Pickleball", city: "Kiên Giang", district: "Phú Quốc", address: "287/2 đường 30 Tháng 4, Dương Đông", pricePerHour: 140000, openMinute: 300, closeMinute: 1320, contactPhone: "0918 400 104" },
  { legacyName: "Sân Cầu Lông Nam Sport – Sân cầu lông Kiên Giang uy tín", name: "Sân Cầu lông Nam Sport Phú Quốc", sport: "Cầu lông", city: "Kiên Giang", district: "Phú Quốc", address: "15 Hùng Vương, Dương Đông", pricePerHour: 90000, openMinute: 300, closeMinute: 1380, contactPhone: "0918 400 105" },
  { legacyName: "Sân CLB TT Thanh thiếu niên Pickleball Hà Huy Tập", name: "CLB Pickleball Hà Huy Tập", sport: "Pickleball", city: "Kiên Giang", district: "Rạch Giá", address: "K13 Hà Huy Tập, An Hòa", pricePerHour: 110000, openMinute: 300, closeMinute: 1320, contactPhone: "0918 400 106" },
  { legacyName: "Cụm sân TDT Stadium", name: "Cụm sân Pickleball TDT Stadium", sport: "Pickleball", city: "Hà Nội", district: "Thanh Xuân", address: "74 Định Công, Phương Liệt", pricePerHour: 160000, openMinute: 300, closeMinute: 1440, contactPhone: "0944 886 660" },
  { legacyName: "Heypick", name: "Heypick Pickleball – Kim Giang", sport: "Pickleball", city: "Hà Nội", district: "Hoàng Mai", address: "Cuối ngõ 292 Kim Giang, Đại Kim", pricePerHour: 140000, openMinute: 300, closeMinute: 1440, contactPhone: "0944 886 660" },
  { legacyName: "Tesco Club Pickleball (Victory Pickleball)", name: "Victory Pickleball – Phú Viên", sport: "Pickleball", city: "Hà Nội", district: "Long Biên", address: "Số 128 ngõ 1 Phú Viên, Bồ Đề", pricePerHour: 150000, openMinute: 300, closeMinute: 1440, contactPhone: "0965 938 690" },
  { legacyName: "Tổ hợp 33 sân Coco Plus 70 An Dương – Tây Hồ", name: "Tổ hợp Pickleball Coco Plus An Dương", sport: "Pickleball", city: "Hà Nội", district: "Tây Hồ", address: "70C An Dương, Yên Phụ", pricePerHour: 190000, openMinute: 360, closeMinute: 1380, contactPhone: "0906 208 868" },
  { legacyName: "Sân Cầu Lông Khánh Trang", name: "Sân Cầu lông Khánh Trang", sport: "Cầu lông", city: "Hà Nội", district: "Hai Bà Trưng", address: "2D Lãng Yên, Bạch Đằng", pricePerHour: 120000, openMinute: 330, closeMinute: 1350, contactPhone: "0912 340 201" },
  { legacyName: "Sân Cầu Lông Chùa Láng", name: "Sân Cầu lông Chùa Láng", sport: "Cầu lông", city: "Hà Nội", district: "Đống Đa", address: "159 Chùa Láng, Láng Thượng", pricePerHour: 130000, openMinute: 330, closeMinute: 1380, contactPhone: "0912 340 202" },
  { legacyName: "Sport YH", name: "Cụm sân Cầu lông Sport Yên Hòa", sport: "Cầu lông", city: "Hà Nội", district: "Cầu Giấy", address: "Khu đô thị Yên Hòa, Cầu Giấy", pricePerHour: 120000, openMinute: 330, closeMinute: 1350, contactPhone: "0912 340 203" },
  { legacyName: "Sân cầu lông Tam Hưng", name: "Sân cầu lông Tam Hưng", sport: "Cầu lông", city: "Hà Nội", district: "Thanh Oai", address: "21 đường số 1, thôn Hưng Giáo, Tam Hưng", pricePerHour: 85000, openMinute: 300, closeMinute: 1320, contactPhone: "0912 340 204" },
  { legacyName: "Sân cầu lông Hưng Pháp 27", name: "Sân cầu lông Hưng Pháp 27", sport: "Cầu lông", city: "TP. Hồ Chí Minh", district: "Thủ Đức", address: "95/1 Bưng Ông Thoàn, Phú Hữu", pricePerHour: 110000, openMinute: 300, closeMinute: 1380, contactPhone: "0912 340 205" },
  { legacyName: "CLB Cầu Lông Trường Chinh 909", name: "CLB Cầu lông Trường Chinh 909", sport: "Cầu lông", city: "TP. Hồ Chí Minh", district: "Tân Phú", address: "909/6 Trường Chinh, Tây Thạnh", pricePerHour: 120000, openMinute: 300, closeMinute: 1380, contactPhone: "0912 340 206" },
  { legacyName: "CLB Cầu Lông Hoàng Văn Thụ", name: "CLB Cầu lông Hoàng Văn Thụ", sport: "Cầu lông", city: "TP. Hồ Chí Minh", district: "Phú Nhuận", address: "202B Hoàng Văn Thụ, Phường 9", pricePerHour: 130000, openMinute: 330, closeMinute: 1380, contactPhone: "0912 340 207" },
  { legacyName: "CLB Cầu Lông Quang Vinh", name: "CLB Cầu lông Quang Vinh", sport: "Cầu lông", city: "TP. Hồ Chí Minh", district: "Quận 12", address: "109 Đông Hưng Thuận, Đông Hưng Thuận", pricePerHour: 100000, openMinute: 300, closeMinute: 1350, contactPhone: "0912 340 208" },
  { legacyName: "Sân cầu lông Tân Sơn 2", name: "Sân cầu lông Tân Sơn 2", sport: "Cầu lông", city: "TP. Hồ Chí Minh", district: "Gò Vấp", address: "717 đường Tân Sơn, Phường 15", pricePerHour: 115000, openMinute: 300, closeMinute: 1380, contactPhone: "0912 340 209" },

  // === 17 sân bổ sung cho đủ 5 môn & 3 thành phố lớn (tổng 60 sân) ===
  { name: "Sân Bóng đá Thành Phát – Hoàng Minh Giám", sport: "Bóng đá", city: "Hà Nội", district: "Cầu Giấy", address: "Số 2 Hoàng Minh Giám, Trung Hòa", pricePerHour: 500000, openMinute: 360, closeMinute: 1380, contactPhone: "0914 660 301" },
  { name: "Cụm sân Bóng đá Tây Mỗ Arena", sport: "Bóng đá", city: "Hà Nội", district: "Nam Từ Liêm", address: "Km 6 Đại lộ Thăng Long, Tây Mỗ", pricePerHour: 420000, openMinute: 330, closeMinute: 1380, contactPhone: "0914 660 302" },
  { name: "Sân Bóng đá Đảo Sen 2", sport: "Bóng đá", city: "Hà Nội", district: "Long Biên", address: "125 phố Nguyễn Sơn, Ngọc Lâm", pricePerHour: 400000, openMinute: 330, closeMinute: 1350, contactPhone: "0914 660 303" },
  { name: "Sân Bóng đá Chảo Lửa Sport", sport: "Bóng đá", city: "TP. Hồ Chí Minh", district: "Tân Bình", address: "30 Phan Thúc Duyện, Phường 4", pricePerHour: 520000, openMinute: 360, closeMinute: 1380, contactPhone: "0914 660 304" },
  { name: "Sân Bóng đá Tân Mỹ – Quận 7", sport: "Bóng đá", city: "TP. Hồ Chí Minh", district: "Quận 7", address: "64 đường Tân Mỹ, Tân Phú", pricePerHour: 480000, openMinute: 330, closeMinute: 1380, contactPhone: "0914 660 305" },
  { name: "Sân Bóng đá Rạch Chiếc Turf", sport: "Bóng đá", city: "TP. Hồ Chí Minh", district: "Thủ Đức", address: "155 Đỗ Xuân Hợp, Phước Long B", pricePerHour: 400000, openMinute: 330, closeMinute: 1350, contactPhone: "0914 660 306" },
  { name: "Sân Bóng đá Hòa Xuân", sport: "Bóng đá", city: "Đà Nẵng", district: "Cẩm Lệ", address: "10 đường Quảng Nam, Hòa Xuân", pricePerHour: 300000, openMinute: 330, closeMinute: 1350, contactPhone: "0914 660 307" },

  { name: "CLB Tennis Hồ Tây", sport: "Tennis", city: "Hà Nội", district: "Tây Hồ", address: "105 Đặng Thai Mai, Quảng An", pricePerHour: 240000, openMinute: 330, closeMinute: 1320, contactPhone: "0915 770 401" },
  { name: "Sân Tennis Nghĩa Đô", sport: "Tennis", city: "Hà Nội", district: "Cầu Giấy", address: "48 Nguyễn Văn Huyên, Nghĩa Đô", pricePerHour: 220000, openMinute: 330, closeMinute: 1350, contactPhone: "0915 770 402" },
  { name: "CLB Tennis Kỳ Hòa", sport: "Tennis", city: "TP. Hồ Chí Minh", district: "Quận 3", address: "238 đường 3 Tháng 2, Phường 12", pricePerHour: 280000, openMinute: 330, closeMinute: 1350, contactPhone: "0915 770 403" },
  { name: "Sân Tennis Nam Viên – Phú Mỹ Hưng", sport: "Tennis", city: "TP. Hồ Chí Minh", district: "Quận 7", address: "16 Nguyễn Văn Linh, Tân Phong", pricePerHour: 250000, openMinute: 330, closeMinute: 1350, contactPhone: "0915 770 404" },
  { name: "CLB Tennis Tiên Sơn", sport: "Tennis", city: "Đà Nẵng", district: "Hải Châu", address: "05 Phan Đăng Lưu, Hòa Cường Bắc", pricePerHour: 180000, openMinute: 330, closeMinute: 1320, contactPhone: "0915 770 405" },

  { name: "Sân Bóng rổ Bách Khoa Arena", sport: "Bóng rổ", city: "Hà Nội", district: "Hai Bà Trưng", address: "42 Tạ Quang Bửu, Bách Khoa", pricePerHour: 320000, openMinute: 360, closeMinute: 1350, contactPhone: "0916 880 501" },
  { name: "Sân Bóng rổ Yên Hòa Hoops", sport: "Bóng rổ", city: "Hà Nội", district: "Cầu Giấy", address: "110 Trung Kính, Yên Hòa", pricePerHour: 350000, openMinute: 360, closeMinute: 1380, contactPhone: "0916 880 502" },
  { name: "Sân Bóng rổ Hùng Vương", sport: "Bóng rổ", city: "TP. Hồ Chí Minh", district: "Quận 5", address: "94 Hồng Bàng, Phường 12", pricePerHour: 380000, openMinute: 360, closeMinute: 1380, contactPhone: "0916 880 503" },
  { name: "Sân Bóng rổ Crescent Court", sport: "Bóng rổ", city: "TP. Hồ Chí Minh", district: "Quận 7", address: "105 Tôn Dật Tiên, Tân Phú", pricePerHour: 400000, openMinute: 360, closeMinute: 1380, contactPhone: "0916 880 504" },
  { name: "Sân Bóng rổ Hải Châu", sport: "Bóng rổ", city: "Đà Nẵng", district: "Hải Châu", address: "18 Phan Châu Trinh, Hải Châu 1", pricePerHour: 220000, openMinute: 330, closeMinute: 1320, contactPhone: "0916 880 505" },
];

const DESCRIPTIONS = {
  "Cầu lông": "Sân thảm PVC tiêu chuẩn thi đấu, hệ thống đèn LED chống chói, trần cao thoáng mát, có khu vực gửi xe và nước uống.",
  "Pickleball": "Mặt sân acrylic độ bám cao đạt chuẩn, lưới thi đấu chắc chắn, khu nghỉ ngơi thoáng mát, hỗ trợ thuê vợt và bóng tại sân.",
  "Bóng đá": "Cỏ nhân tạo êm chân, hạt cao su sạch, hệ thống đèn pha buổi tối sáng rõ, có phòng thay đồ, gửi xe rộng rãi và căng-tin.",
  "Tennis": "Mặt sân cứng chuyên dụng thoát nước nhanh, ánh sáng đèn cao áp đều khắp sân, có khu vực ghế nghỉ và nước giải khát.",
  "Bóng rổ": "Mặt sân phẳng độ nảy chuẩn, bảng rổ kính cường lực chắc chắn, đèn chiếu sáng ban đêm đầy đủ và bãi đỗ xe thuận tiện.",
};

const AMENITIES_BY_SPORT = {
  "Cầu lông": [
    "Thảm PVC đạt chuẩn thi đấu",
    "Đèn LED chống chói",
    "Bãi đỗ xe máy & ô tô",
    "Nước uống & căng-tin",
    "Cho thuê vợt & bán cầu tại quầy",
    "Wi-Fi miễn phí",
  ],
  "Pickleball": [
    "Mặt sân Acrylic chuẩn quốc tế",
    "Lưới thi đấu tiêu chuẩn",
    "Cho thuê vợt & bóng Pickleball",
    "Khu vực nghỉ mát & ghế chờ",
    "Bãi đỗ xe rộng rãi",
    "Nước uống giải khát",
  ],
  "Bóng đá": [
    "Cỏ nhân tạo êm chân",
    "Đèn pha cao áp ban đêm",
    "Phòng thay đồ & tắm nóng lạnh",
    "Cho thuê áo bib & bóng",
    "Căng-tin & nước giải khát",
    "Bãi gửi xe ô tô miễn phí",
  ],
  "Tennis": [
    "Mặt sân cứng thoát nước nhanh",
    "Đèn cao áp chuẩn thi đấu",
    "Cho thuê vợt & bóng Tennis",
    "Khu vực ghế nghỉ có mái che",
    "Phòng tắm & thay đồ",
    "Bãi đỗ xe thuận tiện",
  ],
  "Bóng rổ": [
    "Bảng rổ kính cường lực",
    "Mặt sân độ nảy tiêu chuẩn",
    "Hệ thống đèn chiếu sáng ban đêm",
    "Ghế băng & khu nghỉ VĐV",
    "Nước uống tại sân",
    "Bãi gửi xe miễn phí",
  ],
};

function roundPrice10k(value) {
  return Math.max(40000, Math.round(value / 10000) * 10000);
}

function buildSubCourts(item, index) {
  if (item.sport === "Cầu lông") {
    const count = index % 3 === 0 ? 6 : 4;
    return Array.from({ length: count }, (_, idx) => `Sân ${idx + 1}`);
  }
  if (item.sport === "Pickleball") {
    const count =
      item.name.includes("Sunflower") || item.name.includes("Coco Plus") ? 8 : 4;
    return Array.from({ length: count }, (_, idx) => `Sân ${idx + 1}`);
  }
  if (item.sport === "Bóng đá") return ["Sân 7A", "Sân 7B", "Sân 7C"];
  if (item.sport === "Tennis") return ["Sân 1", "Sân 2", "Sân 3"];
  return ["Sân A", "Sân B"];
}

function buildPriceRules(item) {
  const rules = [];
  const { openMinute, closeMinute, pricePerHour } = item;
  const splitEvening = 1020; // 17:00
  const splitLate = 1320; // 22:00

  if (openMinute < splitEvening) {
    rules.push({
      label: "Giờ thấp điểm (T2 – T6)",
      dayType: "weekday",
      startMinute: openMinute,
      endMinute: Math.min(splitEvening, closeMinute),
      pricePerHour: roundPrice10k(pricePerHour * 0.85),
    });
  }
  const peakStart = Math.max(openMinute, splitEvening);
  const peakEnd = Math.min(splitLate, closeMinute);
  if (peakStart < peakEnd) {
    rules.push({
      label: "Giờ vàng buổi tối (T2 – T6)",
      dayType: "weekday",
      startMinute: peakStart,
      endMinute: peakEnd,
      pricePerHour: roundPrice10k(pricePerHour * 1.2),
    });
  }
  if (closeMinute > splitLate) {
    rules.push({
      label: "Khung giờ khuya (T2 – T6)",
      dayType: "weekday",
      startMinute: Math.max(openMinute, splitLate),
      endMinute: closeMinute,
      pricePerHour: pricePerHour,
    });
  }
  rules.push({
    label: "Cuối tuần (Thứ 7 – Chủ nhật)",
    dayType: "weekend",
    startMinute: openMinute,
    endMinute: closeMinute,
    pricePerHour: roundPrice10k(pricePerHour * 1.15),
  });
  return rules;
}

async function resolveOwner({ ownerId, ownerEmail } = {}) {
  if (ownerId) {
    const byId = await User.findOne({ _id: ownerId, deletedAt: null });
    if (byId) return byId;
  }
  const preferredEmail = (ownerEmail || process.env.SEED_OWNER_EMAIL || "").trim().toLowerCase();
  if (preferredEmail) {
    const byEmail = await User.findOne({ email: preferredEmail, deletedAt: null });
    if (byEmail) return byEmail;
  }
  const existing =
    (await User.findOne({ role: "admin", deletedAt: null }).sort({ createdAt: 1 })) ||
    (await User.findOne({ role: "owner", deletedAt: null }).sort({ createdAt: 1 }));
  if (existing) return existing;
  throw new Error(
    "Không tìm thấy tài khoản quản trị viên hoặc chủ sân trong MongoDB. Hãy đăng ký/đăng nhập trước hoặc đặt SEED_OWNER_EMAIL trong .env.",
  );
}

export async function seedVenueCatalog(options = {}) {
  const owner = await resolveOwner(options);
  const stockImages = new Set(Object.values(IMAGES_BY_SPORT).flat());
  let added = 0;
  let updated = 0;

  for (const venue of venueCatalog) {
    const seedKey = venue.legacySeedKey || `reference-${venue.key}`;
    const existing = await Court.findOne({ seedKey }).lean();
    if (existing?.catalogImported) continue;

    const metadata = {
      address: venue.address,
      city: venue.city,
      district: venue.district,
      catalogImported: true,
      referencePrice: venue.referencePrice || "",
      referenceReview: venue.referenceReview || "",
    };
    if (venue.contactPhone) metadata.contactPhone = venue.contactPhone;

    if (existing) {
      const gallery = (existing.gallery || []).filter((url) => !stockImages.has(url));
      const keepCover = existing.imageUrl && !stockImages.has(existing.imageUrl);
      const imageUrl = keepCover ? existing.imageUrl : venue.imageUrl;
      const amenities = existing.amenities || [];
      const stockAmenities = AMENITIES_BY_SPORT[existing.sport] || [];
      const usesStockAmenities = amenities.length === stockAmenities.length &&
        amenities.every((amenity, index) => amenity === stockAmenities[index]);
      const result = await Court.updateOne({ _id: existing._id, catalogImported: { $ne: true } }, {
        $set: {
          ...metadata,
          imageUrl,
          gallery: [...new Set([imageUrl, ...gallery, venue.imageUrl])].slice(0, 8),
          amenities: [...new Set([...(usesStockAmenities ? [] : amenities), ...venue.amenities])].slice(0, 16),
        },
      }, { runValidators: true });
      updated += result.modifiedCount;
      continue;
    }

    buildSlots(venue.openMinute, venue.closeMinute);
    const document = {
      ...metadata,
      seedKey,
      owner: owner._id,
      name: venue.name,
      sport: venue.sport,
      imageUrl: venue.imageUrl,
      gallery: [venue.imageUrl],
      amenities: venue.amenities,
      pricePerHour: venue.pricePerHour,
      openMinute: venue.openMinute,
      closeMinute: venue.closeMinute,
      subCourts: Array.from({ length: venue.courtCount || 1 }, (_, index) => `Sân ${index + 1}`),
    };
    await new Court(document).validate();
    const result = await Court.updateOne({ seedKey }, { $setOnInsert: document }, { upsert: true });
    added += result.upsertedCount;
  }

  return { added, updated, total: venueCatalog.length };
}

export async function seedCourts(options = {}) {
  const removedDemoOwners =
    (await User.deleteMany({ email: { $in: LEGACY_DEMO_EMAILS } })).deletedCount || 0;
  const targetOwner = await resolveOwner(options);

  let added = 0;
  let updated = 0;
  const sportCounter = {};

  for (let index = 0; index < SEED_ITEMS.length; index++) {
    const item = SEED_ITEMS[index];
    const count = sportCounter[item.sport] || 0;
    sportCounter[item.sport] = count + 1;
    const pool = IMAGES_BY_SPORT[item.sport];
    const primaryIndex = count % pool.length;
    const imageUrl = pool[primaryIndex];
    const gallery = [
      imageUrl,
      ...pool.filter((_, idx) => idx !== primaryIndex),
    ];
    const seedKey = `venue-${String(index + 1).padStart(2, "0")}`;

    const payload = {
      owner: targetOwner._id,
      name: item.name,
      sport: item.sport,
      city: item.city,
      district: item.district,
      address: item.address,
      description: DESCRIPTIONS[item.sport],
      imageUrl,
      gallery,
      contactPhone: item.contactPhone,
      pricePerHour: item.pricePerHour,
      openMinute: item.openMinute,
      closeMinute: item.closeMinute,
      subCourts: buildSubCourts(item, index),
      priceRules: buildPriceRules(item),
      amenities: AMENITIES_BY_SPORT[item.sport],
      seedKey,
    };

    const matchNames = item.legacyName && item.legacyName !== item.name
      ? [item.name, item.legacyName]
      : [item.name];
    const existing = await Court.collection.findOne({
      $or: [
        { seedKey },
        { "source.provider": { $exists: true }, name: { $in: matchNames } },
      ],
    });

    if (existing?.catalogImported) continue;
    if (existing) {
      await Court.collection.updateOne(
        { _id: existing._id },
        { $set: { ...payload, active: existing.active ?? true, updatedAt: new Date() }, $unset: { source: "" } },
      );
      updated += 1;
    } else {
      await Court.updateOne(
        { seedKey },
        { $set: payload, $setOnInsert: { active: true } },
        { upsert: true },
      );
      added += 1;
    }
  }

  const cleaned = await Court.collection.deleteMany({ "source.provider": { $exists: true } });

  return {
    ownerEmail: targetOwner.email || targetOwner.phoneLogin,
    removedDemoOwners,
    removedExternal: cleaned.deletedCount || 0,
    added,
    updated,
    totalSeeded: SEED_ITEMS.length,
  };
}
