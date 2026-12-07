import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  attemptChunkReload,
  isChunkLoadError,
} from "../apps/management/ui/src/lib/lazy-import";

describe("chunk load recovery", () => {
  it("detects Safari, Chrome, Firefox, and Vite CSS chunk load errors", () => {
    expect(
      isChunkLoadError(new TypeError("Importing a module script failed.")),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: https://app.mybonsai.space/assets/quiz-player.js",
        ),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(new Error("error loading dynamically imported module")),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new Error(
          "Unable to preload CSS for https://app.mybonsai.space/assets/rich-content.css",
        ),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of null"))).toBe(
      false,
    );
    expect(isChunkLoadError(null)).toBe(false);
  });

  it("reloads once and enforces a cooldown to prevent reload loops", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    let reloads = 0;
    const reload = () => {
      reloads++;
    };

    expect(attemptChunkReload(storage, reload, 100_000)).toBe(true);
    expect(reloads).toBe(1);

    // Within 15s cooldown -> suppressed
    expect(attemptChunkReload(storage, reload, 105_000)).toBe(false);
    expect(reloads).toBe(1);

    // After 15s cooldown -> allowed again
    expect(attemptChunkReload(storage, reload, 120_000)).toBe(true);
    expect(reloads).toBe(2);
  });

  it("never caches 404 responses for missing /assets/* chunks as immutable", async () => {
    const res = await SELF.fetch(
      "https://app.mybonsai.space/assets/missing-chunk-abc123.js",
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store, no-transform");
  });
});
