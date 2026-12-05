import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { migrateUserIndexes } from "./models/User.js";
import { migrateBookingIndexes } from "./models/Booking.js";
import { Review } from "./models/Review.js";
import { BookingNotification } from "./models/BookingNotification.js";
import { BookingPaymentReceipt } from "./models/BookingPaymentReceipt.js";
import { warmEmailTransport } from "./lib/verification.js";
import { RevokedSession } from "./models/RevokedSession.js";
import { GoogleAuthChallenge } from "./models/GoogleAuthChallenge.js";
import { AssistantProposal } from "./models/AssistantProposal.js";
import { Coupon } from "./models/Coupon.js";

if (!process.env.MONGODB_URI) {
  console.error(
    "Thiếu MONGODB_URI trong .env. Hãy thêm chuỗi kết nối MongoDB Atlas.",
  );
  process.exit(1);
}
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET trong .env cần có ít nhất 32 ký tự.");
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  await Promise.all([migrateUserIndexes(), migrateBookingIndexes(), Review.init(), BookingNotification.init(), BookingPaymentReceipt.init(), RevokedSession.init(), GoogleAuthChallenge.init(), AssistantProposal.init(), Coupon.init()]);
  const port = Number(process.env.PORT) || 4000;
  createApp().listen(port, () => {
    console.log(`Mân Đàn.FC đang chạy tại http://localhost:${port}`);
    warmEmailTransport();
  });
} catch (error) {
  console.error(
    "Không kết nối được MongoDB. Kiểm tra cấu hình Atlas và quyền truy cập mạng.",
  );
  if (process.env.NODE_ENV !== "production") console.error(error.message);
  process.exit(1);
}
