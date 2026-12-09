import { rateLimiter } from "hono-rate-limiter";

const getClientIp = (c: { req: { header: (name: string) => string | undefined } }): string =>
  c.req.header("cf-connecting-ip")?.trim() ||
  c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
  c.req.header("x-real-ip") ||
  "ip";

// Limite General: 100 peticiones por minuto por IP
export const generalLimiter = rateLimiter({
  windowMs: 60 * 1000,
  limit: 100,
  keyGenerator: getClientIp,
  message: { success: false, message: "Demasiadas peticiones, calma un poco." },
});

// Limite Estricto (Login): 5 intentos cada 15 minutos
export const authLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: getClientIp,
  message: {
    success: false,
    message: "Demasiados intentos de login. Bloqueado por 15 min.",
  },
});

// Limite Estricto (Reservas Públicas Web): 10 intentos cada 15 minutos por IP
export const publicBookingLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: getClientIp,
  message: {
    success: false,
    message: "Demasiados intentos de reserva. Intenta nuevamente en unos minutos.",
  },
});
