import test from "node:test";
import assert from "node:assert/strict";
import { extractPublishedCourts, extractDetailedCourts, extractRegionalCourts, extractSingleCourt } from "../lib/alobo-import.js";

test("extracts only published venue facts without inventing prices or schedules", () => {
  const html = `
    <h3>3.1. Sân Cầu Lông Tại TP.HCM</h3>
    <ul><li>Sân Một &#8211; 12 Đường A, TP.HCM</li></ul>
    <h3>3.2. Sân Cầu Lông Tại Hà Nội</h3>
    <ul><li>Sân Hai – 20 Đường B, Hà Nội</li></ul>
    <h2>4. Một Số Lưu Ý</h2><ul><li>Không phải sân – Không nhập</li></ul>
  `;
  const courts = extractPublishedCourts(html);
  assert.deepEqual(courts.map(({ name, city, address }) => ({ name, city, address })), [
    { name: "Sân Một", city: "TP. Hồ Chí Minh", address: "12 Đường A, TP.HCM" },
    { name: "Sân Hai", city: "Hà Nội", address: "20 Đường B, Hà Nội" },
  ]);
  assert.ok(courts.every((court) => !Object.hasOwn(court, "pricePerHour") && !Object.hasOwn(court, "openMinute")));
  assert.throws(() => extractPublishedCourts("<p>Danh sách đã thay đổi</p>"), /không tìm thấy/i);
});

test("extracts published venue details and official booking links", () => {
  const html = `<h3>Sân A</h3><p>Giới thiệu</p><h3>Thông tin chi tiết</h3>
    <blockquote><p>Địa chỉ: 1 Phố A, Hà Nội</p><p>Giờ hoạt động: 05:00 – 22:00</p>
    <p>SDT: 0123 456 789</p><p>Đặt sân: <a href="https://datlich.alobo.vn/san/sport_a">Đặt</a></p></blockquote>
    <img src="https://www.alobo.vn/wp-content/uploads/quang-ba-chung.jpg">
    <h3>Sân không đủ dữ liệu</h3><p>Chưa có địa chỉ</p>`;
  const [court] = extractDetailedCourts(html, { headingTag: "h3", sport: "Cầu lông", city: "Hà Nội", referenceUrl: "https://www.alobo.vn/article/" });
  assert.equal(court.name, "Sân A");
  assert.equal(court.address, "1 Phố A, Hà Nội");
  assert.equal(court.source.publishedHours, "05:00 – 22:00");
  assert.equal(court.source.contactPhone, "0123 456 789");
  assert.equal(court.source.bookingUrl, "https://datlich.alobo.vn/san/sport_a");
  assert.equal(court.pricePerHour, undefined);
  assert.equal(court.imageUrl, undefined);
});

test("recognizes a numbered venue heading written as a bold paragraph", () => {
  const html = `<h2>11. Sân A</h2><ul><li>Địa chỉ: Đường A</li><li><a href="https://datlich.alobo.vn/san/a">Đặt</a></li></ul>
    <p><strong>12. Sân B</strong></p><ul><li>Địa chỉ: Đường B</li><li><a href="https://datlich.alobo.vn/san/b">Đặt</a></li></ul>`;
  const courts = extractDetailedCourts(html, { headingTag: "h2", sport: "Pickleball", city: "Hà Nội", referenceUrl: "https://www.alobo.vn/article/", numbered: true });
  assert.deepEqual(courts.map(({ name }) => name), ["Sân A", "Sân B"]);
  assert.equal(courts[1].address, "Đường B");
});

test("imports verified regional tennis and individual football listings", () => {
  const regional = `<h2>3. P&amp;T Tennis &amp; Pickleball</h2>
    <p>– Địa Chỉ: 1081H Lâm Quang Kỳ, Kiên Giang</p><p>– Thời gian mở cửa: 5h-22h</p>
    <p>– Đặt sân tại: <a href="https://datlich.alobo.vn/san/pt">Đặt</a></p>`;
  const [tennis] = extractRegionalCourts(regional, { city: "Kiên Giang", referenceUrl: "https://www.alobo.vn/article/" });
  assert.equal(tennis.name, "P&T Tennis & Pickleball");
  assert.equal(tennis.sport, "Tennis");
  assert.equal(tennis.source.publishedHours, "5h-22h");
  const single = `<p><strong>Hotline:</strong> 123456789<br><strong>Địa chỉ:</strong> Đường A, Hà Nội</p>
    <p>Đặt sân: <a href="https://datlich.alobo.vn/san/football">Đặt</a></p>`;
  const [football] = extractSingleCourt(single, { name: "Sân bóng A", sport: "Bóng đá", city: "Hà Nội", referenceUrl: "https://www.alobo.vn/article/" });
  assert.equal(football.address, "Đường A, Hà Nội");
  assert.equal(football.source.contactPhone, "123456789");
  assert.equal(football.source.bookingUrl, "https://datlich.alobo.vn/san/football");
});
