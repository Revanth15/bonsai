import { ApiError } from "../../contracts/src/index";

export interface RateLimitOptions {
  kv?: KVNamespace;
  namespace: string;
  key: string;
  limit: number;
  /** Window duration in seconds (minimum 60s to satisfy Cloudflare KV TTL rules). */
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export async function checkRateLimit(
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const windowSec = Math.max(60, Math.round(options.windowSeconds));
  const nowSec = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(nowSec / windowSec);
  const resetAt = (bucket + 1) * windowSec;

  if (!options.kv) {
    return { allowed: true, remaining: options.limit, resetAt };
  }

  const kvKey = `rl:${options.namespace}:${options.key}:${bucket}`;
  try {
    const raw = await options.kv.get(kvKey);
    const current = raw ? Number.parseInt(raw, 10) || 0 : 0;
    if (current >= options.limit) {
      return { allowed: false, remaining: 0, resetAt };
    }
    const next = current + 1;
    await options.kv.put(kvKey, String(next), {
      expirationTtl: Math.max(60, resetAt - nowSec + 5),
    });
    return {
      allowed: true,
      remaining: Math.max(0, options.limit - next),
      resetAt,
    };
  } catch {
    // Fail open on transient KV errors so auth doesn't hard-break.
    return { allowed: true, remaining: options.limit, resetAt };
  }
}

export async function assertRateLimit(
  options: RateLimitOptions,
): Promise<void> {
  const result = await checkRateLimit(options);
  if (!result.allowed) {
    const retryAfter = Math.max(
      1,
      result.resetAt - Math.floor(Date.now() / 1000),
    );
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Too many requests. Please try again shortly.",
      { retryAfter },
    );
  }
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local";
}
