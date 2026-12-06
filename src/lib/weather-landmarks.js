import { weatherAreaKey, weatherProvinceFor } from "../../shared/weather-provinces.js";

// Wikimedia Commons photographs hosted locally, with attribution in the forecast panel.
const photos = [
  ["bac-ninh", "Chùa Bút Tháp", "Tango7174", "VN But Thap3 tango7174.jpg", "CC BY-SA 4.0"],
  ["ca-mau", "Mũi Cà Mau", "Thanhminh2000", "Tuongdaimuicamau.jpg", "CC BY-SA 4.0"],
  ["can-tho", "Chợ nổi Cái Răng", "Bùi Thụy Đào Nguyên", "Một cảnh ở chợ nổi Cái Răng.jpg", "CC BY-SA 3.0"],
  ["cao-bang", "Thác Bản Giốc", "Lê Minh Phát", "Bangioc9tam.jpg", "CC BY 2.0"],
  ["da-nang", "Cầu Rồng", "Supanut Arunoprayote", "Da Nang Dragon Bridge (I).jpg", "CC BY 4.0"],
  ["dak-lak", "Hồ Lắk", "Nguyễn Đông Sơn tại Wikipedia Tiếng Việt", "Lak Lake.jpg", "CC BY-SA 3.0"],
  ["dien-bien", "Điện Biên Phủ", "[Tycho]", "Điện Biên Phủ.JPG", "CC BY-SA 3.0"],
  ["dong-nai", "Vườn quốc gia Cát Tiên", "Vyacheslav Argenberg", "Cat Tien National Park, Vietnam.jpg", "CC BY 2.0"],
  ["dong-thap", "Vườn quốc gia Tràm Chim", "Quoilp tại Wikipedia Tiếng Việt", "Đồng cỏ và chim nước.jpg", "CC BY-SA 3.0"],
  ["gia-lai", "Biển Hồ T’Nưng", "Pxchanh", "Biển Hồ - Pleiku, Gia Lai, Việt Nam.jpg", "CC0"],
  ["ha-noi", "Hồ Gươm", "katiebordner", "Hoan Kiem Lake in Hanoi, Vietnam (26312972785).jpg", "CC BY 2.0"],
  ["ha-tinh", "Biển Thiên Cầm", "Khoitran1957", "Morning of Thiencam.jpg", "CC BY-SA 4.0"],
  ["hai-phong", "Vịnh Lan Hạ", "Christophe95", "View of Lan Ha Bay.jpg", "CC BY-SA 4.0"],
  ["ho-chi-minh", "Chợ Bến Thành", "Jean-Marie Hullot", "Ben Thanh Market.jpg", "CC BY 3.0"],
  ["hue", "Đại Nội Huế", "NguyenThanhBac123", "Đại nội.jpg", "CC0"],
  ["hung-yen", "Phố Hiến", "Hoàng Huy", "Phường Phố Hiến.jpg", "CC BY 3.0"],
  ["khanh-hoa", "Nha Trang", "Kaz Ish", "Nha Trang , Vietnam - panoramio (35).jpg", "CC BY-SA 3.0"],
  ["kien-giang", "Bãi Sao, Phú Quốc", "ntt", "Phu quoc plage sao.jpg", "CC BY-SA 3.0"],
  ["lai-chau", "Đèo Ô Quy Hồ", "Kiếm Anh", "O Quy Ho pass.jpg", "CC BY-SA 4.0"],
  ["lam-dong", "Hồ Xuân Hương", "Diane Selwyn", "Xuan Huong Lake 11.jpg", "CC BY-SA 3.0"],
  ["lang-son", "Động Tam Thanh", "Bùi Thụy Đào Nguyên", "Trong động Tam Thanh.jpg", "CC BY-SA 4.0"],
  ["lao-cai", "Ruộng bậc thang Sa Pa", "Konstantin Krismer", "Terraced fields Sa Pa Vietnam.JPG", "CC BY 3.0"],
  ["nghe-an", "Biển Cửa Lò", "Lê Nguyễn Nhật Long", "Cualovedem.jpg", "CC BY-SA 4.0"],
  ["ninh-binh", "Tam Cốc", "Andre Hospers", "Tam Coc Ninh Binh (81489).jpg", "CC BY 4.0"],
  ["phu-tho", "Đền Hùng", "Bùi Thụy Đào Nguyên", "Cổng đền Hùng (Phú Thọ).jpg", "CC BY-SA 3.0"],
  ["quang-ngai", "Đảo Lý Sơn", "Từ Trung Tâm Dữ Liệu Hoàng Sa", "Mot phan quang canh Ly Son.jpg", "CC BY 3.0"],
  ["quang-ninh", "Vịnh Hạ Long", "Taewangkorea", "Ha Long Bay in 2019.jpg", "CC BY-SA 4.0"],
  ["quang-tri", "Cửa động Phong Nha", "Bùi Thụy Đào Nguyên", "Vào động Phong Nha.jpg", "CC BY-SA 3.0"],
  ["son-la", "Cao nguyên Mộc Châu", "Trần Kiên Trung", "Moc Chau trong suong som (20880297811).jpg", "CC BY 2.0"],
  ["tay-ninh", "Núi Bà Đen", "Prenn", "Chùa Bà và cảnh chân trời, KDL Núi Bà Đen.jpg", "CC BY-SA 3.0"],
  ["thai-nguyen", "Hồ Núi Cốc", "Khanhlinh061288", "Nui Coc Lake1.jpg", "CC BY-SA 3.0"],
  ["thanh-hoa", "Thành nhà Hồ", "Cổng Nam Thành Nhà Hồ", "Cổng Nam.jpg", "CC BY-SA 3.0"],
  ["tuyen-quang", "Đèo Mã Pí Lèng", "NKSTTSSHNVN", "Đèo Mã Pí Lèng 2022.jpg", "CC BY-SA 4.0"],
  ["vinh-long", "Sông nước Đồng Phú", "trungydang", "Nha san tren song, dong phu, long ho, Vinh Long, Vietnam - panoramio.jpg", "CC BY 3.0"],
];

const licenses = new Map([
  ["CC BY 2.0", "licenses/by/2.0/"],
  ["CC BY 3.0", "licenses/by/3.0/"],
  ["CC BY 4.0", "licenses/by/4.0/"],
  ["CC BY-SA 3.0", "licenses/by-sa/3.0/"],
  ["CC BY-SA 4.0", "licenses/by-sa/4.0/"],
  ["CC0", "publicdomain/zero/1.0/"],
]);
const landmarks = new Map(photos.map(([slug, name, author, filename, license]) => [slug.replaceAll("-", ""), {
  name, author, license,
  image: `/images/weather/${slug}.jpg`,
  source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(filename.replaceAll(" ", "_"))}`,
  licenseUrl: `https://creativecommons.org/${licenses.get(license)}`,
}]));

export function weatherLandmark(city) {
  const province = weatherProvinceFor(city)?.name;
  const key = weatherAreaKey(province || city);
  const landmark = landmarks.get(key === "angiang" ? "kiengiang" : key);
  if (!landmark) return null;
  return { ...landmark, alt: `${landmark.name}, ${province || city}` };
}
