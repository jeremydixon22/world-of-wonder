import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signs a blueprint that passed the safety check, so the image and narration
 * endpoints can reject anything this server did not generate and approve.
 * Keyed from the API key, so it works across restarts and instances.
 */
export function signBlueprint(blueprint: unknown, secret: string): string {
  const key = createHmac("sha256", secret).update("wow-media-token-v1").digest();
  return createHmac("sha256", key)
    .update(JSON.stringify(blueprint))
    .digest("base64url");
}

export function verifyBlueprint(
  blueprint: unknown,
  token: unknown,
  secret: string,
): boolean {
  if (typeof token !== "string") return false;
  const expected = Buffer.from(signBlueprint(blueprint, secret));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Binds a generated picture to the story it was made for. */
export function signSceneImage(
  dataUrl: string,
  blueprint: unknown,
  secret: string,
): string {
  return signBlueprint({ sceneImage: dataUrl, blueprint }, secret);
}

export function verifySceneImage(
  dataUrl: string,
  blueprint: unknown,
  token: unknown,
  secret: string,
): boolean {
  return verifyBlueprint({ sceneImage: dataUrl, blueprint }, token, secret);
}

export type TrustProxy = false | "forwarded" | "cloudflare";

/**
 * "true" trusts only the LAST X-Forwarded-For hop (the one our own proxy
 * appended); "cloudflare" trusts CF-Connecting-IP. Anything else trusts neither.
 */
export function parseTrustProxy(value: string | undefined): TrustProxy {
  const v = value?.trim().toLowerCase();
  if (v === "cloudflare") return "cloudflare";
  return v === "true" ? "forwarded" : false;
}

export interface RateLimitConfig {
  defaultMaxPerMinute: number;
  mediaMaxPerMinute: number;
  globalMaxPerMinute: number;
  windowMs?: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  reason?: "ip_limit" | "global_limit";
  retryAfterSec?: number;
  clientKey: string;
}

export function extractClientKey(opts: {
  trustProxy: TrustProxy;
  cfConnectingIp?: string;
  xForwardedFor?: string;
  socketRemoteAddress?: string;
}): string {
  if (opts.trustProxy === "cloudflare") {
    const cf = opts.cfConnectingIp?.trim();
    if (cf) return cf;
  } else if (opts.trustProxy === "forwarded") {
    // Earlier entries are supplied by the client and can be forged
    const xff = opts.xForwardedFor?.split(",").at(-1)?.trim();
    if (xff) return xff;
  }
  return opts.socketRemoteAddress?.trim() || "unknown-client";
}

export function createRateLimiter(config: RateLimitConfig) {
  const windowMs = config.windowMs ?? 60_000;
  const ipBuckets = new Map<string, number[]>();
  let globalBucket: number[] = [];

  function prune(arr: number[], now: number): number[] {
    return arr.filter((t) => now - t < windowMs);
  }

  return {
    check(opts: {
      clientKey: string;
      tier: "default" | "media";
      now?: number;
    }): RateLimitDecision {
      const now = opts.now ?? Date.now();
      globalBucket = prune(globalBucket, now);
      if (globalBucket.length >= config.globalMaxPerMinute) {
        const oldest = globalBucket[0] ?? now;
        return {
          allowed: false,
          reason: "global_limit",
          retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
          clientKey: opts.clientKey,
        };
      }

      const bucketKey = `${opts.tier}:${opts.clientKey}`;
      const limit =
        opts.tier === "media"
          ? config.mediaMaxPerMinute
          : config.defaultMaxPerMinute;
      const recent = prune(ipBuckets.get(bucketKey) || [], now);
      if (recent.length >= limit) {
        const oldest = recent[0] ?? now;
        ipBuckets.set(bucketKey, recent);
        return {
          allowed: false,
          reason: "ip_limit",
          retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
          clientKey: opts.clientKey,
        };
      }

      recent.push(now);
      ipBuckets.set(bucketKey, recent);
      globalBucket.push(now);

      // Bound map growth under high cardinality
      if (ipBuckets.size > 4000) {
        for (const [k, timestamps] of ipBuckets.entries()) {
          const kept = prune(timestamps, now);
          if (kept.length === 0) ipBuckets.delete(k);
          else ipBuckets.set(k, kept);
        }
      }

      return { allowed: true, clientKey: opts.clientKey };
    },
  };
}

export function isOriginAllowed(opts: {
  origin?: string;
  host?: string;
  allowedOriginsEnv?: string;
  nodeEnv?: string;
}): boolean {
  const { origin, host, allowedOriginsEnv, nodeEnv } = opts;
  // Same-origin non-CORS requests or server health checks omit Origin
  if (!origin) return true;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  // Allow exact same-host origin
  if (host && parsedOrigin.host.toLowerCase() === host.toLowerCase()) {
    return true;
  }

  // Explicit allow-list from ALLOWED_ORIGINS (comma-separated full origins)
  const explicit = (allowedOriginsEnv || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (explicit.includes(parsedOrigin.origin.toLowerCase())) {
    return true;
  }

  // Allow localhost dev origins when not in production
  if (nodeEnv !== "production") {
    const h = parsedOrigin.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1") {
      return true;
    }
  }

  return false;
}
