import { createMiddleware } from "hono/factory";
import { ApiResponse } from "../core/api-response";
import type { AppEnv } from "../core/types";

const JWT_BASIC_FORMAT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/**
 * Stateless Bearer token middleware.
 * Validates presence and structural format of the JWT and stores it in context
 * so downstream services forward `Authorization: Bearer <token>` to ikeda-monolith
 * (which performs authoritative RS256 JWKS verification and RBAC checks).
 * Private routes NEVER fall back to an API key.
 */
export const protect = createMiddleware<AppEnv>(async (c, next) => {
  const authHeader = c.req.header("Authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return ApiResponse.error(c, "No autorizado. Token faltante.", null, 401);
  }

  const token = authHeader.slice("Bearer ".length).trim();

  if (!token || !JWT_BASIC_FORMAT.test(token)) {
    return ApiResponse.error(c, "Token inválido o malformado.", null, 401);
  }

  c.set("accessToken", token);
  await next();
});

/**
 * Optional Bearer extractor for hybrid endpoints (e.g. GET /v1/appointments/availability
 * which can be called publicly by AnamiCalendar OR authenticated with excludeId by App Mobile).
 */
export const optionalAuth = createMiddleware<AppEnv>(async (c, next) => {
  const authHeader = c.req.header("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice("Bearer ".length).trim();
    if (token && JWT_BASIC_FORMAT.test(token)) {
      c.set("accessToken", token);
    }
  }
  await next();
});
