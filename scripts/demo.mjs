import path from "node:path";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { createServer as createViteServer } from "vite";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../server/app.js";
import { User } from "../server/models/User.js";
import { Court } from "../server/models/Court.js";
import { Booking } from "../server/models/Booking.js";

process.env.JWT_SECRET = "demo-only-secret-never-used-for-real-accounts";
process.env.VITE_DEMO_MODE = "true";
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(".qa/mongodb-binaries");

let mongo;
let api;
let vite;

async function close() {
  if (vite) await vite.close();
  if (api) await new Promise((resolve) => api.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
}

try {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Booking.init()]);
  const owner = await User.create({
    name: "Chủ sân mẫu",
    email: "owner@demo.local",
    passwordHash: await bcrypt.hash("password123", 10),
    role: "owner",
  });
  await Court.insertMany([
    {
      owner: owner._id,
      name: "Sân cầu lông An Phú (mẫu)",
      sport: "Cầu lông",
      city: "TP. Hồ Chí Minh",
      district: "Thủ Đức",
      address: "12 Đường An Phú",
      description: "Thông tin minh họa cho bản xem thử.",
      imageUrl: "/images/court-badminton.jpg",
      pricePerHour: 120000,
      openMinute: 360,
      closeMinute: 1320,
    },
    {
      owner: owner._id,
      name: "Sân tennis Riverside (mẫu)",
      sport: "Tennis",
      city: "TP. Hồ Chí Minh",
      district: "Bình Thạnh",
      address: "25 Đường ven sông",
      description: "Thông tin minh họa cho bản xem thử.",
      imageUrl: "/images/court-hero.jpg",
      pricePerHour: 250000,
      openMinute: 360,
      closeMinute: 1320,
    },
    {
      owner: owner._id,
      name: "Sân pickleball Thảo Điền (mẫu)",
      sport: "Pickleball",
      city: "TP. Hồ Chí Minh",
      district: "Thủ Đức",
      address: "8 Đường Thảo Điền",
      description: "Thông tin minh họa cho bản xem thử.",
      imageUrl: "/images/court-pickleball.jpg",
      pricePerHour: 180000,
      openMinute: 360,
      closeMinute: 1320,
    },
  ]);
  api = await new Promise((resolve) => {
    const server = createApp().listen(0, "127.0.0.1", () => resolve(server));
  });
  vite = await createViteServer({
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: { "/api": `http://127.0.0.1:${api.address().port}` },
    },
  });
  await vite.listen();
  console.log("Bản xem thử: http://127.0.0.1:5173");
  console.log("Tài khoản chủ sân mẫu: owner@demo.local / password123");
  console.log("Dữ liệu mẫu sẽ bị xóa khi dừng ứng dụng. Nhấn Ctrl+C để dừng.");
  process.once("SIGINT", async () => {
    await close();
    process.exit(0);
  });
  process.once("SIGTERM", async () => {
    await close();
    process.exit(0);
  });
} catch (error) {
  console.error("Không thể khởi động bản xem thử:", error.message);
  await close();
  process.exitCode = 1;
}
