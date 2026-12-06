import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../server/models/User.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!process.env.MONGODB_URI || !email) {
  console.error("Cần MONGODB_URI trong .env và email đã đăng ký: npm run admin:grant -- email@example.com");
  process.exit(1);
}
await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
try {
  const user = await User.findOne({ email });
  if (!user) {
    console.error("Không tìm thấy tài khoản. Hãy đăng ký trước khi cấp quyền.");
    process.exitCode = 1;
  } else if (!user.emailVerified) {
    console.error("Tài khoản cần xác thực email trước khi được cấp quyền quản trị.");
    process.exitCode = 1;
  } else {
    user.role = "admin";
    await user.save();
    console.log(`Đã cấp quyền quản trị cho ${user.email}.`);
  }
} finally { await mongoose.disconnect(); }
