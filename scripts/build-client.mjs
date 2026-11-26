import { mkdir, writeFile } from "node:fs/promises";
import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";

export async function buildClientBundles(minify = true) {
  await viteBuild({
    configFile: "apps/management/ui/vite.config.ts",
    build: {
      minify: minify ? "esbuild" : false,
    },
    logLevel: "warn",
  });
  const sdk = await esbuild({
    entryPoints: ["apps/content/client/storage.ts"],
    bundle: true,
    minify,
    sourcemap: false,
    write: false,
    format: "iife",
    target: "es2022",
  });
  await mkdir("apps/content/src/generated", { recursive: true });
  await writeFile(
    "apps/content/src/generated/storage-sdk.ts",
    `// Generated from apps/content/client/storage.ts by scripts/build-client.mjs\nexport const STORAGE_SDK_JS = ${JSON.stringify(sdk.outputFiles[0].text)};\n`,
    "utf8",
  );
}
