import { spawnSync } from "node:child_process";
const environment = process.argv[2];
if (!["production", "staging"].includes(environment)) {
  console.error("Usage: npm run deploy -- staging|production");
  process.exit(1);
}
function run(args) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(["scripts/build.mjs"]);
for (const app of ["content", "management"])
  run([
    "node_modules/wrangler/bin/wrangler.js",
    "deploy",
    "--dry-run",
    "--config",
    `apps/${app}/wrangler.jsonc`,
    "--env",
    environment,
  ]);
run([
  "node_modules/wrangler/bin/wrangler.js",
  "d1",
  "migrations",
  "apply",
  "DB",
  "--remote",
  "--config",
  "apps/management/wrangler.jsonc",
  "--env",
  environment,
]);
for (const app of ["content", "management"])
  run([
    "node_modules/wrangler/bin/wrangler.js",
    "deploy",
    "--config",
    `apps/${app}/wrangler.jsonc`,
    "--env",
    environment,
  ]);
