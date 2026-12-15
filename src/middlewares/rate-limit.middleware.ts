import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../core/types";

const getClientIp = (c: { req: { header: (name: string) => string | undefined } }): string =>
  c.req.header("cf-connecting-ip")?.trim() ||
  c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
  c.req.header("x-real-ip") ||
  "ip";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimiterOptions {
  windowMs: number;
  limit: number;
  message: { success: false; message: string };
}

/**
 * Workers-safe in-memory rate limiter (no global-scope `setInterval`).
 * Expired buckets are evicted lazily on incoming requests.
 */
function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  return createMiddleware<AppEnv>(async (c, next) => {
    const now = Date.now();
    const key = getClientIp(c);

    // Lazy eviction to keep memory bounded without background timers
    if (buckets.size > 1000) {
      for (const [k, entry] of buckets) {
        if (entry.resetAt <= now) {
          buckets.delete(k);
        }
      }
    }

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, options.limit - bucket.count);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    c.header("RateLimit-Limit", String(options.limit));
    c.header("RateLimit-Remaining", String(remaining));
    c.header("RateLimit-Reset", String(retryAfterSec));

    if (bucket.count > options.limit) {
      c.header("Retry-After", String(retryAfterSec));
      return c.json(options.message, 429);
    }

    await next();
  });
}

// Limite General: 100 peticiones por minuto por IP
export const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 100,
  message: { success: false, message: "Demasiadas peticiones, calma un poco." },
});

// Limite Estricto (Login): 5 intentos cada 15 minutos
export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: {
    success: false,
    message: "Demasiados intentos de login. Bloqueado por 15 min.",
  },
});

// Limite Estricto (Reservas Públicas Web): 10 intentos cada 15 minutos por IP
export const publicBookingLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: {
    success: false,
    message: "Demasiados intentos de reserva. Intenta nuevamente en unos minutos.",
  },
});
