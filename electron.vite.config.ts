import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const sharedAlias = {
  "@shared": path.resolve(__dirname, "src/shared"),
};

export default defineConfig({
  main: {
    build: {
      outDir: "out/main",
      rollupOptions: {
        input: path.resolve(__dirname, "src/main/index.ts"),
      },
    },
    resolve: {
      alias: sharedAlias,
    },
  },
  preload: {
    build: {
      outDir: "out/preload",
      rollupOptions: {
        input: path.resolve(__dirname, "src/preload/index.ts"),
      },
    },
    resolve: {
      alias: sharedAlias,
    },
  },
  renderer: {
    root: path.resolve(__dirname, "src/renderer"),
    build: {
      outDir: "out/renderer",
      rollupOptions: {
        input: path.resolve(__dirname, "src/renderer/index.html"),
      },
    },
    resolve: {
      alias: {
        ...sharedAlias,
        "@": path.resolve(__dirname, "src/renderer/src"),
      },
    },
    plugins: [react()],
  },
});
