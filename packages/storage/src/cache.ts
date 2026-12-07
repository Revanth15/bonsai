export const DEFAULT_CACHE_ORIGIN = "https://app.mybonsai.space";

export interface ContentEdgeCache {
  match(cacheKey: string): Promise<Response | undefined>;
  put(
    cacheKey: string,
    response: Response,
    waitUntil?: (promise: Promise<unknown>) => void,
  ): Promise<void>;
  delete(cacheKey: string): Promise<boolean>;
}

/**
 * Resolves a real Cloudflare zone origin for `caches.default` keys.
 * Cloudflare's Cache API ignores or drops synthetic/unrouted `.internal` domains
 * in production, so keys must use an HTTPS origin belonging to the Worker's zone.
 */
export function resolveCacheOrigin(baseUrl?: string | null): string {
  if (!baseUrl) return DEFAULT_CACHE_ORIGIN;
  try {
    const normalized = baseUrl.replace(/\{[^}]+\}/g, "cache");
    const parsed = new URL(normalized);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname !== "localhost" &&
      !parsed.hostname.endsWith(".internal")
    ) {
      return parsed.origin;
    }
  } catch {
    // Fall back to default production zone origin.
  }
  return DEFAULT_CACHE_ORIGIN;
}

export function renderedHtmlCacheKey(
  r2Key: string,
  sdkHash: string,
  origin: string = DEFAULT_CACHE_ORIGIN,
): string {
  return `${origin}/__bonsai_cache/v1/rendered/${encodeURIComponent(r2Key)}?sdk=${encodeURIComponent(sdkHash)}`;
}

export function rawBlobCacheKey(
  r2Key: string,
  origin: string = DEFAULT_CACHE_ORIGIN,
): string {
  return `${origin}/__bonsai_cache/v1/raw/${encodeURIComponent(r2Key)}`;
}

export function createImmutableCachedResponse(
  body: string | Uint8Array,
  contentType: string,
  etag?: string,
): Response {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
  };
  if (etag) headers.ETag = etag;
  return new Response(body, { status: 200, headers });
}

function normalizeKeyForOrigin(cacheKey: string, origin?: string): string {
  if (!origin || cacheKey.startsWith(origin + "/")) return cacheKey;
  try {
    const parsed = new URL(cacheKey);
    return `${origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return cacheKey;
  }
}

export function createDefaultEdgeCache(origin?: string): ContentEdgeCache {
  const resolvedOrigin = origin ? resolveCacheOrigin(origin) : undefined;
  const getCache = (): Cache | null => {
    try {
      if (typeof caches !== "undefined" && caches?.default) {
        return caches.default;
      }
    } catch {
      // Cache API unavailable in this runtime.
    }
    return null;
  };

  return {
    async match(cacheKey: string): Promise<Response | undefined> {
      const cache = getCache();
      if (!cache) return undefined;
      try {
        const key = normalizeKeyForOrigin(cacheKey, resolvedOrigin);
        return await cache.match(new Request(key, { method: "GET" }));
      } catch {
        return undefined;
      }
    },

    async put(
      cacheKey: string,
      response: Response,
      waitUntil?: (promise: Promise<unknown>) => void,
    ): Promise<void> {
      const cache = getCache();
      if (!cache) return;
      const key = normalizeKeyForOrigin(cacheKey, resolvedOrigin);
      const write = cache
        .put(new Request(key, { method: "GET" }), response)
        .catch(() => undefined);
      if (waitUntil) {
        waitUntil(write);
      } else {
        await write;
      }
    },

    async delete(cacheKey: string): Promise<boolean> {
      const cache = getCache();
      if (!cache) return false;
      try {
        const key = normalizeKeyForOrigin(cacheKey, resolvedOrigin);
        return await cache.delete(new Request(key, { method: "GET" }));
      } catch {
        return false;
      }
    },
  };
}
