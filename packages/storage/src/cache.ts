const CACHE_ORIGIN = "https://cache.bonsai.internal";

export interface ContentEdgeCache {
  match(cacheKey: string): Promise<Response | undefined>;
  put(
    cacheKey: string,
    response: Response,
    waitUntil?: (promise: Promise<unknown>) => void,
  ): Promise<void>;
  delete(cacheKey: string): Promise<boolean>;
}

export function renderedHtmlCacheKey(r2Key: string, sdkHash: string): string {
  return `${CACHE_ORIGIN}/v1/rendered/${encodeURIComponent(r2Key)}?sdk=${encodeURIComponent(sdkHash)}`;
}

export function rawBlobCacheKey(r2Key: string): string {
  return `${CACHE_ORIGIN}/v1/raw/${encodeURIComponent(r2Key)}`;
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

export function createDefaultEdgeCache(): ContentEdgeCache {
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
        return await cache.match(new Request(cacheKey, { method: "GET" }));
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
      const write = cache
        .put(new Request(cacheKey, { method: "GET" }), response)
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
        return await cache.delete(new Request(cacheKey, { method: "GET" }));
      } catch {
        return false;
      }
    },
  };
}
