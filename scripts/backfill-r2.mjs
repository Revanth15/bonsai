import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const noVerify = args.has("--no-verify");
const batchArg = process.argv.find((arg) => arg.startsWith("--batch-size="));
const batchSize = batchArg ? Number(batchArg.split("=")[1]) : 50;

if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) {
  console.error("Invalid --batch-size (expected integer 1..500).");
  process.exit(1);
}

if (args.has("--remote")) {
  console.error(
    "Remote backfill is disabled until staging/production R2 buckets are provisioned. Run locally with `npm run backfill:local`.",
  );
  process.exit(1);
}

// Bundle `packages/core/src/backfill.ts` into ESM and execute it against the shared local Miniflare D1 + R2.
const bundled = await build({
  entryPoints: ["packages/core/src/backfill.ts"],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2024",
});

const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text, "utf8").toString("base64")}`;
const { backfillLegacyDocuments } = await import(moduleUrl);

const mf = new Miniflare(
  convertV4MiniflareOptions({
    port: 0,
    host: "127.0.0.1",
    resourcePersistencePath: ".wrangler/local",
    workers: [
      {
        name: "html-daemon-backfill",
        modules: true,
        script: "export default { fetch() { return new Response('ok'); } };",
        compatibilityDate: "2026-11-16",
        d1Databases: { DB: "html-daemon-local" },
        r2Buckets: { CONTENT_BUCKET: "html-daemon-content-local" },
      },
    ],
  }),
);

await mf.ready;
try {
  const db = await mf.getD1Database("DB", "html-daemon-backfill");
  const bucket = await mf.getR2Bucket("CONTENT_BUCKET", "html-daemon-backfill");

  const report = await backfillLegacyDocuments({
    db,
    bucket,
    batchSize,
    dryRun,
    verify: !noVerify,
    onProgress: (event) => {
      console.log(
        `[${event.status}] ${event.documentId} -> ${event.r2Key}${event.error ? ` (${event.error})` : ""}`,
      );
    },
  });

  console.log(JSON.stringify(report, null, 2));
  if (report.failed > 0) {
    process.exitCode = 1;
  }
} finally {
  await mf.dispose();
}
