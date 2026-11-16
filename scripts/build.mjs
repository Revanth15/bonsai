import { build } from "esbuild";
await build({
  entryPoints: ["apps/management/ui/app.ts"],
  bundle: true,
  minify: true,
  sourcemap: false,
  outfile: "apps/management/public/app.js",
  target: "es2022",
});
