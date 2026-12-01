import "dotenv/config";
import mongoose from "mongoose";
import { Court } from "./models/Court.js";
import { User } from "./models/User.js";
import { migrateBookingIndexes } from "./models/Booking.js";
import { Review } from "./models/Review.js";
import { seedCourts, seedVenueCatalog } from "./lib/seed-data.js";

if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI trong .env.");

await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
try {
  await Promise.all([User.init(), Court.init(), migrateBookingIndexes(), Review.init()]);
  if (process.argv.includes("--catalog")) {
    const { added, updated, total } = await seedVenueCatalog();
    console.log(`Danh mục ${total} sân. Đã thêm ${added} sân và bổ sung ${updated} hồ sơ có sẵn.`);
  } else {
    const result = await seedCourts();
    console.log(
      `Đã seed xong cho tài khoản ${result.ownerEmail}: xóa ${result.removedDemoOwners} tài khoản demo cũ, xóa ${result.removedExternal} sân nguồn ngoài, thêm mới ${result.added} sân, cập nhật ${result.updated} sân (tổng ${result.totalSeeded} sân mẫu).`,
    );
  }
} finally {
  await mongoose.disconnect();
}
