import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  appType: "spa",
  build: { outDir: "dist/client", emptyOutDir: false, sourcemap: false },
  server: {
    host: "0.0.0.0",
    strictPort: true,
    watch: {
      ignored: [
        "**/node_modules/**",
        "**/node_modules/.vite-temp/**",
        "**/.vite/**",
        "**/.vite-temp/**",
        "**/dist/**",
        "**/build/**",
        "**/coverage/**",
        "**/tmp/**",
      ],
    },
  },
  preview: {
    allowedHosts: ["4173-i3btsi9wohncl4kv0d511-7848150d.sg1.manus.computer"],
  },
});
