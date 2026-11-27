import { createHash } from "node:crypto";

export const REFERENCE_URL =
  "https://www.alobo.vn/cach-dat-san-cau-long-online-vo-cung-don-gian-qua-ung-dung-alobo/";
export const BOOKING_URL = "https://datlich.alobo.vn/";
export const DETAILED_SOURCES = [
  { referenceUrl: "https://www.alobo.vn/dia-diem-dat-san-cau-long-ha-noi/", headingTag: "h3", sport: "Cầu lông", city: "Hà Nội" },
  { referenceUrl: "https://www.alobo.vn/san-pickleball-o-ha-noi-dang-de-trai-nghiem/", headingTag: "h2", sport: "Pickleball", city: "Hà Nội", numbered: true },
];
export const REGIONAL_SOURCE = {
  type: "regional", city: "Kiên Giang",
  referenceUrl: "https://www.alobo.vn/8-san-cau-long-pickleball-kien-giang-ma-dan-the-thao-nen-biet/",
};
export const SINGLE_SOURCE = {
  type: "single", name: "Sân bóng Huyền Anh 2", sport: "Bóng đá", city: "Hà Nội",
  referenceUrl: "https://www.alobo.vn/cung-alobo-kham-pha-san-bong-huyen-anh-2/",
};

function courtKey(city, name) {
  return createHash("sha256").update(`${city}:${name.toLowerCase()}`).digest("hex");
}

function textContent(html) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([0-9a-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)))
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPublishedCourts(html) {
  const headings = [
    { marker: /3\.1\.\s*Sân Cầu Lông Tại TP\.HCM/i, city: "TP. Hồ Chí Minh" },
    { marker: /3\.2\.\s*Sân Cầu Lông Tại Hà Nội/i, city: "Hà Nội" },
  ];
  const courts = [];
  for (const { marker, city } of headings) {
    const heading = marker.exec(html);
    if (!heading) throw new Error("Không tìm thấy mục danh sách sân trong bài viết ALOBO.");
    const afterHeading = html.slice(heading.index);
    const nextHeading = afterHeading.slice(heading[0].length).search(/<h[23]\b/i);
    const section = nextHeading < 0 ? afterHeading : afterHeading.slice(0, heading[0].length + nextHeading);
    const list = /<ul\b[^>]*>([\s\S]*?)<\/ul>/i.exec(section);
    if (!list) throw new Error("Không tìm thấy danh sách sân trong bài viết ALOBO.");
    const items = [...list[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
    for (const item of items) {
      const [name, ...addressParts] = textContent(item[1]).split(/\s+[–—]\s+/);
      const address = addressParts.join(" – ").trim();
      if (!name || !address) throw new Error("Thông tin sân ALOBO không đầy đủ, dừng nhập.");
      const key = courtKey(city, name);
      courts.push({ name, sport: "Cầu lông", city, address, source: { provider: "alobo", key, referenceUrl: REFERENCE_URL, bookingUrl: BOOKING_URL } });
    }
    if (!items.length) throw new Error("Không tìm thấy sân nào trong danh sách ALOBO.");
  }
  return courts;
}

export function extractDetailedCourts(html, { headingTag, sport, city, referenceUrl, numbered = false }) {
  if (!["h2", "h3"].includes(headingTag)) throw new Error("Tiêu đề nguồn không hợp lệ.");
  const re = new RegExp(`<${headingTag}\\b[^>]*>([\\s\\S]*?)<\\/${headingTag}>`, "gi");
  const headings = [...html.matchAll(re)].map((match) => ({ index: match.index, end: match.index + match[0].length, title: textContent(match[1]) }))
    .filter(({ title }) => title && !/^thông tin chi tiết$/i.test(title) && (!numbered || /^\d+\.\s/.test(title)));
  if (numbered) {
    const paragraphs = /<p\b[^>]*>\s*<(?:strong|b)\b[^>]*>(\d+\.\s*[\s\S]*?)<\/(?:strong|b)>\s*<\/p>/gi;
    for (const match of html.matchAll(paragraphs))
      headings.push({ index: match.index, end: match.index + match[0].length, title: textContent(match[1]) });
    headings.sort((a, b) => a.index - b.index);
  }
  const courts = [];
  for (let index = 0; index < headings.length; index++) {
    const heading = headings[index];
    const name = heading.title.replace(/^\d+\.\s*/, "").trim();
    const section = html.slice(heading.end, headings[index + 1]?.index ?? html.length);
    const blocks = [...section.matchAll(/<(blockquote|ul)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
    const details = blocks.find((block) => /Địa chỉ\s*:/i.test(textContent(block[2])));
    if (!details) continue;
    const lines = [...details[2].matchAll(/<(li|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((match) => textContent(match[2]));
    const value = (label) => lines.find((line) => label.test(line))?.replace(label, "").trim() || "";
    const address = value(/^Địa chỉ\s*:\s*/i);
    const publishedHours = value(/^Giờ hoạt động\s*:\s*/i);
    const contactPhone = value(/^S(?:Đ|D)T\s*:\s*/i);
    const booking = /href=["'](https:\/\/datlich\.alobo\.vn\/san\/[^"'?#\s]+)["']/i.exec(details[2]);
    if (!address || !booking || !name) continue;
    // Only use an image that appears within this venue's description, before
    // its contact block; later images may belong to another venue or the footer.
    const image = /<img\b[^>]*\bsrc=["'](https:\/\/www\.alobo\.vn\/wp-content\/uploads\/[^"']+)["']/i.exec(section.slice(0, details.index));
    courts.push({
      name, sport, city, address,
      ...(image ? { imageUrl: image[1] } : {}),
      source: { provider: "alobo", key: courtKey(city, name), referenceUrl, bookingUrl: booking[1], publishedHours, contactPhone },
    });
  }
  return courts;
}

export function extractRegionalCourts(html, { city, referenceUrl }) {
  const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map((match) => ({ index: match.index, end: match.index + match[0].length, title: textContent(match[1]) }))
    .filter(({ title }) => /^\d+\.\s*/.test(title));
  const courts = [];
  for (let index = 0; index < headings.length; index++) {
    const heading = headings[index];
    const name = heading.title.replace(/^\d+\.\s*/, "").trim();
    const section = html.slice(heading.end, headings[index + 1]?.index ?? html.length);
    const lines = [...section.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => textContent(match[1]));
    const value = (label) => lines.find((line) => label.test(line))?.replace(label, "").trim() || "";
    const address = value(/^[-–—]?\s*Địa chỉ\s*:\s*/i);
    const publishedHours = value(/^[-–—]?\s*(?:Thời gian mở cửa|Giờ hoạt động)\s*:\s*/i);
    const booking = /href=["'](https:\/\/datlich\.alobo\.vn\/san\/[^"'?#\s]+)["']/i.exec(section);
    const sport = /tennis/i.test(name) ? "Tennis" : /cầu lông|badminton/i.test(name) ? "Cầu lông" : /pickleball/i.test(name) ? "Pickleball" : "";
    if (!address || !booking || !sport) continue;
    const image = /<img\b[^>]*\bsrc=["'](https:\/\/www\.alobo\.vn\/wp-content\/uploads\/[^"']+)["']/i.exec(section);
    courts.push({
      name, sport, city, address, ...(image ? { imageUrl: image[1] } : {}),
      source: { provider: "alobo", key: courtKey(city, name), referenceUrl, bookingUrl: booking[1], publishedHours },
    });
  }
  return courts;
}

export function extractSingleCourt(html, { name, sport, city, referenceUrl }) {
  const lines = html.replace(/<br\s*\/?\s*>|<\/p>/gi, "\n").split("\n").map(textContent);
  const value = (label) => lines.find((line) => label.test(line))?.replace(label, "").trim() || "";
  const address = value(/^Địa chỉ\s*:\s*/i);
  const contactPhone = value(/^Hotline\s*:\s*/i);
  const booking = /href=["'](https:\/\/datlich\.alobo\.vn\/san\/[^"'?#\s]+)["']/i.exec(html);
  if (!address || !booking) return [];
  return [{ name, sport, city, address, source: { provider: "alobo", key: courtKey(city, name), referenceUrl, bookingUrl: booking[1], contactPhone } }];
}
