import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const rootDir = import.meta.dirname;
const rootPackageJson = JSON.parse(
  readFileSync(resolve(rootDir, "../../../package.json"), "utf8"),
) as { version?: string };
const appVersion = rootPackageJson.version ?? "0.0.0";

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
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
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
      "/privacy": "http://127.0.0.1:8787",
      "/terms": "http://127.0.0.1:8787",
      "/refunds": "http://127.0.0.1:8787",
    },
  },
});
