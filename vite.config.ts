import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ mode }) => ({
  plugins: mode === "release" ? cloudflare() : [],
  build: { outDir: mode === "release" ? "release-dist" : "web-dist" },
}));
