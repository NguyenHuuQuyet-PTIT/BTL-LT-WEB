import "dotenv/config";
import mongoose from "mongoose";
import { extractPublishedCourts, extractDetailedCourts, extractRegionalCourts, extractSingleCourt, REFERENCE_URL, DETAILED_SOURCES, REGIONAL_SOURCE, SINGLE_SOURCE } from "./lib/alobo-import.js";
import { savePublishedCourts } from "./lib/alobo-database.js";

if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI trong .env.");

const sources = [{ referenceUrl: REFERENCE_URL }, ...DETAILED_SOURCES, REGIONAL_SOURCE, SINGLE_SOURCE];
const results = await Promise.allSettled(sources.map(async (source) => {
  const response = await fetch(source.referenceUrl, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await response.text();
  const records = source.headingTag ? extractDetailedCourts(html, source)
    : source.type === "regional" ? extractRegionalCourts(html, source)
      : source.type === "single" ? extractSingleCourt(html, source)
        : extractPublishedCourts(html);
  if (!records.length) throw new Error("Không tìm thấy danh sách sân.");
  return records;
}));
const courts = results.flatMap((result, index) => {
  if (result.status === "fulfilled") return result.value;
  console.warn(`Không nhập được nguồn ${sources[index].referenceUrl}: ${result.reason.message}`);
  return [];
});
if (!courts.length) throw new Error("Không lấy được dữ liệu từ các bài viết ALOBO.");
await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
try {
  const { added, updated } = await savePublishedCourts(courts);
  console.log(`Đã nhập từ ALOBO: ${added} sân mới, ${updated} sân cập nhật.`);
} finally {
  await mongoose.disconnect();
}
