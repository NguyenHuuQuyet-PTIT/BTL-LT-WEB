import mongoose from "mongoose";
import { createApp } from "../server/app.js";
import { migrateUserIndexes } from "../server/models/User.js";
import { migrateBookingIndexes } from "../server/models/Booking.js";
import { BookingNotification } from "../server/models/BookingNotification.js";
import { BookingPaymentReceipt } from "../server/models/BookingPaymentReceipt.js";
import { RevokedSession } from "../server/models/RevokedSession.js";
import { Review } from "../server/models/Review.js";
import { GoogleAuthChallenge } from "../server/models/GoogleAuthChallenge.js";
import { AssistantProposal } from "../server/models/AssistantProposal.js";
import { Coupon } from "../server/models/Coupon.js";

const app = createApp();
let connection;

async function connect() {
  if (
    !process.env.MONGODB_URI ||
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32
  )
    throw new Error("Missing environment configuration");
  if (!connection) {
    connection = (async () => {
      if (mongoose.connection.readyState !== 1)
        await mongoose.connect(process.env.MONGODB_URI, {
          serverSelectionTimeoutMS: 10000,
        });
      await Promise.all([migrateUserIndexes(), migrateBookingIndexes(), Review.init(), BookingNotification.init(), BookingPaymentReceipt.init(), RevokedSession.init(), GoogleAuthChallenge.init(), AssistantProposal.init(), Coupon.init()]);
    })().catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, "http://localhost");
    const route = url.searchParams.get("route");
    let routePath = url.pathname;
    if (url.pathname === "/api/index" && route) {
      if (!/^[a-z\d/_-]+$/i.test(route))
        return res.status(400).json({ message: "Đường dẫn không hợp lệ." });
      url.searchParams.delete("route");
      routePath = `/api/${route}`;
      req.url = `${routePath}${url.search}`;
    }
    // Geolocation, weather and OAuth start can serve requests without MongoDB.
    const withoutDatabase = (req.method === "GET" && ["/api/auth/config", "/api/auth/google/start", "/api/weather/location", "/api/weather"].includes(routePath)) ||
      (req.method === "POST" && routePath === "/api/weather/nearby");
    if (!withoutDatabase) await connect();
    return app(req, res);
  } catch {
    return res
      .status(503)
      .json({
        message: "Không thể kết nối cơ sở dữ liệu. Vui lòng thử lại sau.",
      });
  }
}
