import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const management = mode === "management";

  return {
    plugins: [
      react(),
      tailwindcss(),
      management && {
        name: "management-page-title",
        transformIndexHtml(html) {
          return html.replace(/<title>[^<]*<\/title>/, "<title>Quản lý sân — Mân Đàn.FC</title>");
        },
      },
    ],
    define: { __APP_PORTAL__: JSON.stringify(management ? "management" : "customer") },
    build: { outDir: management ? "dist-management" : "dist" },
    server: { proxy: { "/api": { target: "http://127.0.0.1:4000", changeOrigin: false } } },
  };
});
