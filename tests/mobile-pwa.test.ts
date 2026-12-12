import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import { isImageMime, resolveFileMimeType } from "../packages/core/src/files";
import {
  buildSnapFilename,
  buildSnapPageTitle,
  defaultSnapTitle,
  slugifySnapFilename,
} from "../apps/management/ui/src/lib/camera-image";

const bindings = env as ManagementEnv;
const origin = "http://localhost:8787";

function mgmtFetch(path: string, init: RequestInit = {}) {
  return management.fetch(new Request(origin + path, init), bindings);
}

describe("BON-30: Mobile PWA manifest, service worker & camera snap helpers", () => {
  it("serves installable PWA manifest with proper content-type, icons, and shortcuts", async () => {
    const res = await mgmtFetch("/manifest.webmanifest");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain(
      "application/manifest+json",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    const manifest = (await res.json()) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
      shortcuts: Array<{ name: string; url: string }>;
    };

    expect(manifest.id).toBe("/");
    expect(manifest.short_name).toBe("Bonsai");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(
      manifest.icons.some((i) => i.sizes === "192x192" && i.purpose === "any"),
    ).toBe(true);
    expect(
      manifest.icons.some(
        (i) => i.sizes === "512x512" && i.purpose === "maskable",
      ),
    ).toBe(true);
    expect(manifest.shortcuts.some((s) => s.url === "/?action=snap")).toBe(
      true,
    );
    expect(manifest.shortcuts.some((s) => s.url === "/review")).toBe(true);
  });

  it("serves /sw.js with no-cache headers and root service-worker scope", async () => {
    const res = await mgmtFetch("/sw.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(
      "no-cache, no-store, must-revalidate",
    );
    expect(res.headers.get("service-worker-allowed")).toBe("/");
    const text = await res.text();
    expect(text).toContain('addEventListener("fetch"');
    expect(text).toContain('url.pathname.startsWith("/v1/")');
  });

  it("recognizes mobile camera HEIC/HEIF image types alongside JPEG/PNG/WebP", () => {
    expect(resolveFileMimeType("tutorial-page-1.heic")).toBe("image/heic");
    expect(resolveFileMimeType("IMG_0042.HEIF")).toBe("image/heif");
    expect(isImageMime("image/heic")).toBe(true);
    expect(isImageMime("image/heif")).toBe(true);
    expect(isImageMime("image/jpeg")).toBe(true);
  });

  it("formats camera snap titles and filenames cleanly for single and multi-page tutorials", () => {
    expect(slugifySnapFilename("Week 5: Integration by Parts!")).toBe(
      "week-5-integration-by-parts",
    );
    expect(slugifySnapFilename("   ")).toBe("handwritten-tutorial");

    expect(buildSnapFilename("Tutorial 4", 0, 1, ".jpg")).toBe(
      "tutorial-4.jpg",
    );
    expect(buildSnapFilename("Tutorial 4", 0, 3, ".jpg")).toBe(
      "tutorial-4-p1.jpg",
    );
    expect(buildSnapFilename("Tutorial 4", 2, 3, "png")).toBe(
      "tutorial-4-p3.png",
    );

    expect(buildSnapPageTitle("Linear Algebra HW", 0, 1)).toBe(
      "Linear Algebra HW",
    );
    expect(buildSnapPageTitle("Linear Algebra HW", 1, 2)).toBe(
      "Linear Algebra HW (Page 2)",
    );

    const generated = defaultSnapTitle(new Date("2026-10-15T14:30:00Z"));
    expect(generated).toContain("Handwritten Tutorial —");
  });
});
