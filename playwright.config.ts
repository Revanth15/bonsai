import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://localhost:8787", headless: true },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:8787/health",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      REVMAIL_URL: "",
      REVMAIL_API_KEY: "",
    },
  },
  timeout: 30000,
});
