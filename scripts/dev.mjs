import { readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";
import { parse } from "jsonc-parser";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
await build({
  entryPoints: ["apps/management/ui/app.ts"],
  bundle: true,
  outfile: "apps/management/public/app.js",
  target: "es2022",
});
const workers = [];
for (const app of ["management", "content"]) {
  const config = parse(await readFile(`apps/${app}/wrangler.jsonc`, "utf8"));
  const result = await build({
    entryPoints: [`apps/${app}/src/index.ts`],
    bundle: true,
    write: false,
    format: "esm",
    target: "es2024",
  });
  workers.push({
    name: config.name,
    modules: true,
    script: result.outputFiles[0].text,
    compatibilityDate: config.compatibility_date,
    bindings: config.vars,
    d1Databases: { DB: "html-daemon-local" },
    ...(app === "management"
      ? {
          assets: {
            directory: "apps/management/public",
            binding: "ASSETS",
            run_worker_first: true,
            routerConfig: { has_user_worker: true },
          },
        }
      : {}),
    unsafeDirectSockets: [
      { host: "127.0.0.1", port: app === "management" ? 8787 : 8788 },
    ],
  });
}
// One runtime owns the shared local D1 database, avoiding concurrent SQLite locks.
const mf = new Miniflare(
  convertV4MiniflareOptions({
    port: 0,
    host: "127.0.0.1",
    resourcePersistencePath: ".wrangler/local",
    workers,
  }),
);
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
  )
    continue;
  const sql = await readFile("migrations/" + file, "utf8");
  await db.batch([
    ...sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => db.prepare(s)),
    db.prepare("INSERT INTO _local_migrations(name) VALUES (?)").bind(file),
  ]);
}
if (process.argv.includes("--migrate-only")) await mf.dispose();
else {
  console.log(
    "Admin/API: http://localhost:8787\nHTML viewer: http://localhost:8788/d/{id}",
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, async () => {
      await mf.dispose();
      process.exit(0);
    });
}
