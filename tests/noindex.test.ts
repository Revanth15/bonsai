import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import { injectSharedOgMeta } from "../apps/management/src/og";
import { contentHeaders } from "../apps/content/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const origin = "http://localhost:8787";

function mgmtFetch(path: string, init: RequestInit = {}) {
  return management.fetch(new Request(origin + path, init), bindings);
}

describe("BON-35: X-Robots-Tag noindex headers on auth routes & unlisted share links", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  it("returns X-Robots-Tag: noindex, nofollow on auth screens and auth endpoints", async () => {
    for (const path of [
      "/",
      "/login",
      "/signup",
      "/oauth/authorize",
      "/api/auth/get-session",
    ]) {
      const res = await mgmtFetch(path);
      expect(res.headers.get("x-robots-tag"), `path=${path}`).toBe(
        "noindex, nofollow",
      );
    }
  });

  it("returns X-Robots-Tag: noindex, nofollow on unlisted classmate share routes", async () => {
    for (const path of [
      "/q/00000000-0000-4000-8000-000000000001",
      "/s/00000000-0000-4000-8000-000000000001",
      "/v1/public/documents/00000000-0000-4000-8000-000000000001",
    ]) {
      const res = await mgmtFetch(path);
      expect(res.headers.get("x-robots-tag"), `path=${path}`).toBe(
        "noindex, nofollow",
      );
    }
  });

  it("injects meta robots noindex into shared OG HTML and sets X-Robots-Tag on content worker headers", () => {
    const html = `<!doctype html><html><head><title>Bonsai</title><meta name="description" content="desc" /></head><body></body></html>`;
    const rewritten = injectSharedOgMeta(
      html,
      {
        id: "00000000-0000-4000-8000-000000000001",
        title: "Organic Chem Midterm",
        kind: "quiz",
        subject: "CHEM 201",
        questionCount: 12,
        isPasscodeProtected: false,
      },
      "https://app.mybonsai.space/q/00000000-0000-4000-8000-000000000001",
      "https://app.mybonsai.space",
    );
    expect(rewritten).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    );

    const headers = contentHeaders("https://app.mybonsai.space");
    expect(headers["X-Robots-Tag"]).toBe("noindex, nofollow");
  });
});
