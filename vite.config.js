import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: { __APP_PORTAL__: JSON.stringify(mode === "management" ? "management" : "customer") },
  build: { outDir: mode === "management" ? "dist-management" : "dist" },
  server: { proxy: { "/api": { target: "http://127.0.0.1:4000", changeOrigin: false } } },
}));
