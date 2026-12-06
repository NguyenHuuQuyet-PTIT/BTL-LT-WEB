import { weatherProvinceFor } from "../../shared/weather-provinces.js";

// Vercel sends ISO 3166-2 subdivision codes. Several codes still name pre-merger provinces.
// https://www.iso.org/obp/ui/#iso:code:3166:VN
const provinceByCode = {
  "01": "Lai Châu",
  "02": "Lào Cai",
  "03": "Hà Giang",
  "04": "Cao Bằng",
  "05": "Sơn La",
  "06": "Yên Bái",
  "07": "Tuyên Quang",
  "09": "Lạng Sơn",
  "13": "Quảng Ninh",
  "14": "Hòa Bình",
  "15": "Hà Nội", // Retired Hà Tây code.
  "18": "Ninh Bình",
  "20": "Thái Bình",
  "21": "Thanh Hóa",
  "22": "Nghệ An",
  "23": "Hà Tĩnh",
  "24": "Quảng Bình",
  "25": "Quảng Trị",
  "26": "Huế",
  "27": "Quảng Nam",
  "28": "Kon Tum",
  "29": "Quảng Ngãi",
  "30": "Gia Lai",
  "31": "Bình Định",
  "32": "Phú Yên",
  "33": "Đắk Lắk",
  "34": "Khánh Hòa",
  "35": "Lâm Đồng",
  "36": "Ninh Thuận",
  "37": "Tây Ninh",
  "39": "Đồng Nai",
  "40": "Bình Thuận",
  "41": "Long An",
  "43": "Bà Rịa - Vũng Tàu",
  "44": "An Giang",
  "45": "Đồng Tháp",
  "46": "Tiền Giang",
  "47": "Kiên Giang",
  "49": "Vĩnh Long",
  "50": "Bến Tre",
  "51": "Trà Vinh",
  "52": "Sóc Trăng",
  "53": "Bắc Kạn",
  "54": "Bắc Giang",
  "55": "Bạc Liêu",
  "56": "Bắc Ninh",
  "57": "Bình Dương",
  "58": "Bình Phước",
  "59": "Cà Mau",
  "61": "Hải Dương",
  "63": "Hà Nam",
  "66": "Hưng Yên",
  "67": "Nam Định",
  "68": "Phú Thọ",
  "69": "Thái Nguyên",
  "70": "Vĩnh Phúc",
  "71": "Điện Biên",
  "72": "Đắk Nông",
  "73": "Hậu Giang",
  CT: "Cần Thơ",
  DN: "Đà Nẵng",
  HN: "Hà Nội",
  HP: "Hải Phòng",
  SG: "TP. Hồ Chí Minh",
};

export function estimateIpProvince(cityHeader = "", regionHeader = "") {
  const code = regionHeader.trim().toUpperCase().replace(/^VN-/, "");
  const byRegion = Object.hasOwn(provinceByCode, code) ? weatherProvinceFor(provinceByCode[code]) : undefined;
  let byCity;
  if (cityHeader.length <= 240) {
    try {
      const city = decodeURIComponent(cityHeader);
      if (city.length <= 80) byCity = weatherProvinceFor(city);
    } catch {
      // An invalid city header can be ignored when the region code is available.
    }
  }
  if (byRegion && byCity && byRegion.name !== byCity.name) return "";
  return (byRegion ?? byCity)?.name ?? "";
}
