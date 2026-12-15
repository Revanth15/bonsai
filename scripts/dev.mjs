import { readFile, readdir } from "node:fs/promises";
import { existsSync, watch } from "node:fs";
import { build } from "esbuild";
import { parse } from "jsonc-parser";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { buildClientBundles } from "./build-client.mjs";

await buildClientBundles(false);

async function loadDevVars(paths) {
  const vars = {};
  for (const filePath of paths) {
    if (!existsSync(filePath)) continue;
    const raw = await readFile(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key) vars[key] = value;
    }
  }
  return vars;
}

const sharedDevVars = await loadDevVars([".dev.vars"]);
const forwardedEnvKeys = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "VIEWER_JWT_PRIVATE_KEY",
  "VIEWER_JWT_PUBLIC_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "REVMAIL_URL",
  "REVMAIL_API_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_SECRET",
  "STRIPE_PUB",
  "STRIPE_MANAGED_PAYMENTS",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_BLOOM_MONTHLY",
  "STRIPE_PRICE_BLOOM_ANNUAL",
  "STRIPE_PRICE_BLOOM_SEMESTER_PASS",
  "STRIPE_PRICE_CENTRE_MONTHLY",
  "STRIPE_PRICE_CENTRE_ANNUAL",
];

const workers = [];
for (const app of ["management", "content"]) {
  const config = parse(await readFile(`apps/${app}/wrangler.jsonc`, "utf8"));
  const appDevVars = await loadDevVars([`apps/${app}/.dev.vars`]);
  const extraBindings = {};
  for (const key of forwardedEnvKeys) {
    if (
      app === "content" &&
      key !== "VIEWER_JWT_PUBLIC_KEY"
    ) {
      continue;
    }
    const val = process.env[key] ?? appDevVars[key] ?? sharedDevVars[key];
    if (val !== undefined && val !== "") {
      extraBindings[key] = val;
    }
  }

  const result = await build({
    entryPoints: [`apps/${app}/src/index.ts`],
    bundle: true,
    write: false,
    format: "esm",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    external: ["node:*", "cloudflare:*"],
  });
  workers.push({
    name: config.name,
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags ?? [],
    bindings: { ...config.vars, ...extraBindings },
    d1Databases: { DB: "html-daemon-local" },
    r2Buckets: { CONTENT_BUCKET: "html-daemon-content-local" },
    ...(app === "management"
      ? {
          kvNamespaces: { AUTH_KV: "html-daemon-auth-kv-local" },
          assets: {
            directory: "apps/management/dist",
            binding: "ASSETS",
            run_worker_first: config.assets?.run_worker_first ?? true,
            routerConfig: { has_user_worker: true },
          },
        }
      : {}),
    unsafeDirectSockets: [
      {
        host: "127.0.0.1",
        port:
          app === "management"
            ? Number(process.env.MANAGEMENT_PORT ?? 8787)
            : Number(process.env.CONTENT_PORT ?? 8788),
      },
    ],
  });
}

function splitSqlStatements(sql) {
  return sql
    .replace(/--[^\n]*/g, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

// One runtime owns the shared local D1 database, R2 bucket, and KV namespace.
const buildMiniflareOptions = () =>
  convertV4MiniflareOptions({
    port: 0,
    host: "127.0.0.1",
    resourcePersistencePath:
      process.env.LOCAL_PERSIST_PATH ?? ".wrangler/local",
    workers,
  });

const mf = new Miniflare(buildMiniflareOptions());
await mf.ready;

const db = await mf.getD1Database("DB", "html-daemon");
await db
  .prepare(
    "CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)",
  )
  .run();

for (const file of (await readdir("migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  if (
    await db
      .prepare("SELECT name FROM _local_migrations WHERE name=?")
      .bind(file)
      .first()
  ) {
    continue;
  }
  const sql = await readFile("migrations/" + file, "utf8");
  const statements = splitSqlStatements(sql);
  await db.batch([
    ...statements.map((s) => db.prepare(s)),
    db.prepare("INSERT INTO _local_migrations(name) VALUES (?)").bind(file),
  ]);
}

if (process.argv.includes("--migrate-only")) {
  await mf.dispose();
} else {
  // Refresh Miniflare's static asset manifest whenever `apps/management/dist`
  // is rebuilt (e.g. by `npm run build`), so newly content-hashed JS/CSS files
  // don't 404 until the dev server is manually restarted.
  const distDir = "apps/management/dist";
  const indexHtmlPath = `${distDir}/index.html`;
  let lastIndexHtml = existsSync(indexHtmlPath)
    ? await readFile(indexHtmlPath, "utf8")
    : "";
  let reloadTimer = null;
  let reloading = false;
  let reloadQueued = false;

  const refreshAssets = async () => {
    if (reloading) {
      reloadQueued = true;
      return;
    }
    if (!existsSync(indexHtmlPath)) return;
    let nextIndexHtml;
    try {
      nextIndexHtml = await readFile(indexHtmlPath, "utf8");
    } catch {
      return;
    }
    if (nextIndexHtml === lastIndexHtml) return;
    reloading = true;
    try {
      await mf.setOptions(buildMiniflareOptions());
      lastIndexHtml = nextIndexHtml;
      console.log("Reloaded management UI assets.");
    } catch (err) {
      console.error("Failed to reload management UI assets:", err);
    } finally {
      reloading = false;
      if (reloadQueued) {
        reloadQueued = false;
        void refreshAssets();
      }
    }
  };

  let distWatcher = null;
  if (existsSync(distDir)) {
    distWatcher = watch(distDir, () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        reloadTimer = null;
        void refreshAssets();
      }, 250);
    });
  }

  console.log(
    "Admin/API: http://localhost:8787\nHTML viewer: http://localhost:8788/d/{id}",
  );
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      distWatcher?.close();
      await mf.dispose();
      process.exit(0);
    });
  }
}
