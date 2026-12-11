import { describe, expect, it } from "vitest";
import type { ViewerTokenResponse } from "../packages/contracts/src/index";
import {
  getUsableViewerUrl,
  isViewerTokenUsable,
  VIEWER_TOKEN_EXPIRY_BUFFER_MS,
} from "../apps/management/ui/src/lib/viewer-token";

function makeToken(expiresAt: string): ViewerTokenResponse {
  return {
    token: "header.payload.sig",
    viewerUrl: "https://content.example.com/d/123?vt=header.payload.sig",
    expiresAt,
    mode: "view",
  };
}

describe("viewer token usability guard", () => {
  const now = Date.parse("2026-12-11T12:00:00.000Z");

  it("treats tokens well before expiry as usable", () => {
    const token = makeToken("2026-12-11T12:30:00.000Z");
    expect(isViewerTokenUsable(token, now)).toBe(true);
    expect(getUsableViewerUrl(token, now)).toBe(token.viewerUrl);
  });

  it("rejects expired tokens", () => {
    const token = makeToken("2026-12-11T11:59:00.000Z");
    expect(isViewerTokenUsable(token, now)).toBe(false);
    expect(getUsableViewerUrl(token, now)).toBeNull();
  });

  it("rejects tokens inside the expiry safety buffer", () => {
    const insideBuffer = new Date(
      now + VIEWER_TOKEN_EXPIRY_BUFFER_MS - 1_000,
    ).toISOString();
    const token = makeToken(insideBuffer);
    expect(isViewerTokenUsable(token, now)).toBe(false);
    expect(getUsableViewerUrl(token, now)).toBeNull();
  });

  it("returns null for missing or empty data", () => {
    expect(isViewerTokenUsable(null, now)).toBe(false);
    expect(isViewerTokenUsable(undefined, now)).toBe(false);
    expect(getUsableViewerUrl(null, now)).toBeNull();
  });
});
