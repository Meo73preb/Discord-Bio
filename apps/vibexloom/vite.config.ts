import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const appDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "/vibexloom/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(appDir, "src") },
  },
  build: {
    outDir: "../../public/vibexloom",
    emptyOutDir: true,
    sourcemap: false,
    minify: "esbuild",
    assetsDir: "assets",
  },
});
