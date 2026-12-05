// Province names and previous jurisdictions follow Resolution 202/2025/QH15.
// Forecasts use a representative locality when no more precise location is available.
const provinces = [
  ["An Giang", "Long Xuyên", 10.39, 105.43, ["Kiên Giang"]],
  ["Bắc Ninh", "Bắc Ninh", 21.19, 106.07, ["Bắc Giang"]],
  ["Cà Mau", "Cà Mau", 9.18, 105.15, ["Bạc Liêu"]],
  ["Cần Thơ", "Cần Thơ", 10.04, 105.79, ["Hậu Giang", "Sóc Trăng"]],
  ["Cao Bằng", "Cao Bằng", 22.67, 106.26],
  ["Đà Nẵng", "Đà Nẵng", 16.05, 108.20, ["Quảng Nam"]],
  ["Đắk Lắk", "Buôn Ma Thuột", 12.67, 108.05, ["Phú Yên", "Dak Lak", "Đắc Lắc"]],
  ["Điện Biên", "Điện Biên Phủ", 21.39, 103.02],
  ["Đồng Nai", "Biên Hòa", 10.95, 106.82, ["Bình Phước"]],
  ["Đồng Tháp", "Cao Lãnh", 10.46, 105.63, ["Tiền Giang"]],
  ["Gia Lai", "Pleiku", 13.98, 108.00, ["Bình Định", "Plây Cu", "Quy Nhơn"]],
  ["Hà Nội", "Hà Nội", 21.03, 105.85, ["Ha Noi City", "Hanoi Capital"]],
  ["Hà Tĩnh", "Hà Tĩnh", 18.34, 105.90],
  ["Hải Phòng", "Hải Phòng", 20.86, 106.68, ["Hải Dương"]],
  ["Huế", "Huế", 16.46, 107.59, ["Thừa Thiên Huế", "Thừa Thiên - Huế"]],
  ["Hưng Yên", "Hưng Yên", 20.65, 106.06, ["Thái Bình"]],
  ["Khánh Hòa", "Nha Trang", 12.25, 109.19, ["Ninh Thuận"]],
  ["Lai Châu", "Lai Châu", 22.40, 103.46],
  ["Lâm Đồng", "Đà Lạt", 11.94, 108.46, ["Đắk Nông", "Bình Thuận"]],
  ["Lạng Sơn", "Lạng Sơn", 21.85, 106.75],
  ["Lào Cai", "Lào Cai", 22.48, 103.97, ["Yên Bái"]],
  ["Nghệ An", "Vinh", 18.68, 105.68],
  ["Ninh Bình", "Ninh Bình", 20.25, 105.97, ["Hà Nam", "Nam Định"]],
  ["Phú Thọ", "Việt Trì", 21.32, 105.40, ["Vĩnh Phúc", "Hòa Bình"]],
  ["Quảng Ngãi", "Quảng Ngãi", 15.12, 108.79, ["Kon Tum"]],
  ["Quảng Ninh", "Hạ Long", 20.95, 107.08],
  ["Quảng Trị", "Đông Hà", 16.82, 107.10, ["Quảng Bình"]],
  ["Sơn La", "Sơn La", 21.33, 103.91],
  ["Tây Ninh", "Tây Ninh", 11.31, 106.10, ["Long An"]],
  ["Thái Nguyên", "Thái Nguyên", 21.59, 105.84, ["Bắc Kạn", "Bắc Cạn"]],
  ["Thanh Hóa", "Thanh Hóa", 19.81, 105.78],
  ["TP. Hồ Chí Minh", "Hồ Chí Minh", 10.78, 106.70, ["Sài Gòn", "HCM", "TPHCM", "Bình Dương", "Bà Rịa - Vũng Tàu", "Vũng Tàu"]],
  ["Tuyên Quang", "Tuyên Quang", 21.82, 105.21, ["Hà Giang"]],
  ["Vĩnh Long", "Vĩnh Long", 10.25, 105.97, ["Bến Tre", "Trà Vinh"]],
];

export function weatherAreaKey(value) {
  if (typeof value !== "string") return "";
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d")
    .replace(/[^a-z0-9 ]/g, " ").trim()
    .replace(/^(?:thanh pho|tp|tinh)\s+/, "").replace(/\s+(?:city|province)$/, "").replace(/\s+/g, "");
}

export const weatherProvinceOptions = Object.freeze(provinces.map(([name]) => name));

const byName = new Map();
for (const [name, locality, latitude, longitude, aliases = []] of provinces) {
  const province = { name, locality, latitude, longitude };
  for (const place of [name, locality, ...aliases]) byName.set(weatherAreaKey(place), province);
}

export function weatherProvinceFor(value) {
  return byName.get(weatherAreaKey(value));
}
