import "dotenv/config";
import mongoose from "mongoose";
import { User } from "./models/User.js";
import { Court } from "./models/Court.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!process.env.MONGODB_URI || !email) {
  console.error(
    "Cần MONGODB_URI trong .env và email của một tài khoản chủ sân: npm run seed -- email@example.com",
  );
  process.exit(1);
}

const demoCourts = [
  {
    name: "Sân cầu lông An Phú (mẫu)",
    sport: "Cầu lông",
    city: "TP. Hồ Chí Minh",
    district: "Thủ Đức",
    address: "12 Đường An Phú",
    description:
      "Dữ liệu minh họa cho dự án; chủ sân có thể chỉnh sửa hoặc ẩn sân này.",
    imageUrl: "/images/court-badminton.jpg",
    pricePerHour: 120000,
  },
  {
    name: "Sân tennis Riverside (mẫu)",
    sport: "Tennis",
    city: "TP. Hồ Chí Minh",
    district: "Bình Thạnh",
    address: "25 Đường ven sông",
    description:
      "Dữ liệu minh họa cho dự án; chủ sân có thể chỉnh sửa hoặc ẩn sân này.",
    imageUrl: "/images/court-hero.jpg",
    pricePerHour: 250000,
  },
  {
    name: "Sân pickleball Thảo Điền (mẫu)",
    sport: "Pickleball",
    city: "TP. Hồ Chí Minh",
    district: "Thủ Đức",
    address: "8 Đường Thảo Điền",
    description:
      "Dữ liệu minh họa cho dự án; chủ sân có thể chỉnh sửa hoặc ẩn sân này.",
    imageUrl: "/images/court-pickleball.jpg",
    pricePerHour: 180000,
  },
];

try {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  const owner = await User.findOne({ email, role: "owner" });
  if (!owner)
    throw new Error(
      "Không tìm thấy tài khoản chủ sân với email này. Hãy đăng ký tài khoản chủ sân trước.",
    );
  let created = 0;
  for (const court of demoCourts) {
    const result = await Court.updateOne(
      { owner: owner._id, name: court.name },
      {
        $setOnInsert: {
          ...court,
          owner: owner._id,
          openMinute: 360,
          closeMinute: 1320,
        },
      },
      { upsert: true },
    );
    created += result.upsertedCount;
  }
  console.log(`Đã thêm ${created} sân mẫu. Các sân mẫu đã có không bị ghi đè.`);
} catch (error) {
  console.error("Không tạo được dữ liệu mẫu:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
