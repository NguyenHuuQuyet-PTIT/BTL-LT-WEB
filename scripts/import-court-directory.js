import "dotenv/config";
import mongoose from "mongoose";
import { importCourtDirectory } from "../server/lib/court-directory.js";
import { publishVerifiedCourtCatalog } from "../server/lib/verified-court-catalog.js";

try {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu cấu hình MongoDB.");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false });
  const apply = process.argv.includes("--apply");
  const importer = process.argv.includes("--legacy") ? importCourtDirectory : publishVerifiedCourtCatalog;
  const result = await importer({ apply });
  console.log(JSON.stringify({ mode: apply ? "apply" : "preview", ...result }));
} catch (error) {
  console.error(`Không thể nhập danh mục sân (${error.name}${error.code ? ` ${error.code}` : ""}).`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
