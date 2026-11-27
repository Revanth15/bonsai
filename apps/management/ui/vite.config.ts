import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const rootDir = import.meta.dirname;

function stripSonnerStyleInjection(): Plugin {
  return {
    name: "strip-sonner-style-injection",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("/sonner/dist/") && !id.includes("\\sonner\\dist\\")) {
        return null;
      }
      if (!code.includes("__insertCSS(")) return null;
      return {
        code: code.replace(/__insertCSS\("[\s\S]*?"\);?/g, ""),
        map: null,
      };
    },
  };
}

export default defineConfig({
  root: rootDir,
  plugins: [stripSonnerStyleInjection(), react(), tailwindcss()],
  optimizeDeps: {
    exclude: ["sonner"],
  },
  resolve: {
    alias: {
      "@": resolve(rootDir, "src"),
    },
  },
  publicDir: resolve(rootDir, "public"),
  build: {
    outDir: resolve(rootDir, "../dist"),
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      "/v1": "http://127.0.0.1:8787",
      "/health": "http://127.0.0.1:8787",
    },
  },
});
