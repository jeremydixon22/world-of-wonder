import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Parental lock: a cookie that restricts this browser to KidZone until the
 * PIN is entered. The PIN is never stored. The cookie holds a random id plus
 * an HMAC that needs the server's secret, so it cannot be guessed offline.
 */
export const LOCK_COOKIE = "wow_device_lock";
/** Browsers cap cookies near 400 days; every visit renews it. */
export const LOCK_MAX_AGE_SEC = 400 * 24 * 60 * 60;
export const PIN_RE = /^\d{6,12}$/;

const COOKIE_RE = /^([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/;

function pinMac(id: string, pin: string, secret: string): string {
  const key = createHmac("sha256", secret).update("wow-device-lock-v1").digest();
  return createHmac("sha256", key).update(`${id}:${pin}`).digest("base64url");
}

export function createLockCookie(pin: string, secret: string): string {
  const id = randomBytes(16).toString("hex");
  return `${id}.${pinMac(id, pin, secret)}`;
}

/** Returns the lock's id, or null when this browser is not locked. */
export function lockId(cookie: string | undefined): string | null {
  return cookie?.match(COOKIE_RE)?.[1] ?? null;
}

export function pinOpensLock(
  cookie: string | undefined,
  pin: string,
  secret: string,
): boolean {
  const match = cookie?.match(COOKIE_RE);
  if (!match) return false;
  return timingSafeEqual(
    Buffer.from(pinMac(match[1], pin, secret)),
    Buffer.from(match[2]),
  );
}
