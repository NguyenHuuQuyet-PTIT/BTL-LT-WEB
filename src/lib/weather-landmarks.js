const landmarks = {
  danang: {
    name: "Cầu Rồng", alt: "Cầu Rồng, Đà Nẵng", image: "/images/weather/da-nang.jpg",
    author: "Supanut Arunoprayote", source: "https://commons.wikimedia.org/wiki/File:Da_Nang_Dragon_Bridge_(I).jpg",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  },
  hanoi: {
    name: "Hồ Gươm", alt: "Hồ Gươm, Hà Nội", image: "/images/weather/ha-noi.jpg",
    author: "katiebordner", source: "https://commons.wikimedia.org/wiki/File:Hoan_Kiem_Lake_in_Hanoi,_Vietnam_(26312972785).jpg",
    license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
  },
  hochiminh: {
    name: "Chợ Bến Thành", alt: "Chợ Bến Thành, TP. Hồ Chí Minh", image: "/images/weather/ho-chi-minh.jpg",
    author: "Jean-Marie Hullot", source: "https://commons.wikimedia.org/wiki/File:Ben_Thanh_Market.jpg",
    license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
  },
  kiengiang: {
    name: "Bãi Sao, Phú Quốc", alt: "Bãi Sao, Kiên Giang", image: "/images/weather/kien-giang.jpg",
    author: "ntt", source: "https://commons.wikimedia.org/wiki/File:Phu_quoc_plage_sao.jpg",
    license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
  },
};

export function weatherLandmark(city) {
  const key = String(city || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/^(?:thanh pho|tp|tinh)\s+/, "").replace(/\s+/g, "");
  return landmarks[key] || null;
}
