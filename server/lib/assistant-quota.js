import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { ipKeyGenerator } from "express-rate-limit";
import { httpError } from "./http.js";

const WINDOW_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
let indexPromise;

async function increment(collection, key, limit, expiresAt) {
  try {
    await collection.updateOne(
      { _id: key, count: { $lt: limit } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true },
    );
    return true;
  } catch (error) {
    if (error?.code === 11000) {
      const retry = await collection.updateOne({ _id: key, count: { $lt: limit } }, { $inc: { count: 1 } });
      return retry.matchedCount === 1;
    }
    throw error;
  }
}

export const assistantQuota = {
  async consume(ip, now = Date.now(), scope = "customer") {
    if (!["customer", "management"].includes(scope)) throw new Error("Invalid assistant quota scope");
    if (!mongoose.connection.db) throw httpError(503, "Chatbot tạm thời không khả dụng. Vui lòng thử lại sau.");
    const collection = mongoose.connection.db.collection("assistant_quotas");
    indexPromise ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch((error) => {
      indexPromise = undefined;
      throw error;
    });
    await indexPromise;
    const window = Math.floor(now / WINDOW_MS);
    const day = Math.floor(now / DAY_MS);
    const ipHash = createHash("sha256").update(ipKeyGenerator(ip || "unknown")).digest("hex");
    const prefix = scope === "management" ? "management:" : "";
    if (!await increment(collection, `${prefix}ip:${window}:${ipHash}`, 18, new Date((window + 1) * WINDOW_MS))) {
      throw httpError(429, "Bạn gửi tin nhắn quá nhanh. Vui lòng chờ một lát rồi thử lại.");
    }
    if (!await increment(collection, `${prefix}global:${day}`, 300, new Date((day + 1) * DAY_MS))) {
      throw httpError(503, "Chatbot đã đạt giới hạn sử dụng hôm nay. Vui lòng thử lại sau.");
    }
  },
};
