import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";
import { parse } from "jsonc-parser";
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "apps/management/wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("migrations"),
          TEST_PRODUCTION: Object.fromEntries(
            ["management", "content"].map((app) => [
              app,
              parse(readFileSync(`apps/${app}/wrangler.jsonc`, "utf8")).env
                .production,
            ]),
          ),
        },
      },
    })),
  ],
  test: { include: ["tests/*.test.ts"] },
});
