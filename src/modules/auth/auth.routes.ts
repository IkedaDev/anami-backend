import { createRoute, z } from "@hono/zod-openapi";
import { AuthController } from "./auth.controller";
import {
  authResponseSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
} from "./auth.schema";
import { AuthService } from "./auth.service";

const service = new AuthService();
const controller = new AuthController(service);

const loginRoute = createRoute({
  method: "post",
  path: "/auth/login",
  tags: ["Auth"],
  summary: "User Login",
  description: "Authenticates via identity-api and returns access + refresh tokens.",
  request: {
    body: {
      content: {
        "application/json": { schema: loginSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Login successful",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: authResponseSchema,
          }),
        },
      },
    },
    401: { description: "Invalid credentials" },
  },
});

const refreshRoute = createRoute({
  method: "post",
  path: "/auth/refresh",
  tags: ["Auth"],
  summary: "Refresh JWT Token",
  description: "Exchanges a valid refresh token for a new token pair.",
  request: {
    body: {
      content: {
        "application/json": { schema: refreshTokenSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Token refreshed",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: authResponseSchema,
          }),
        },
      },
    },
    401: { description: "Invalid or expired refresh token" },
  },
});

const renewRoute = createRoute({
  method: "post",
  path: "/auth/renew",
  tags: ["Auth"],
  summary: "Renew JWT Token (alias of /auth/refresh)",
  description: "Alias for /auth/refresh to preserve mobile app compatibility.",
  request: {
    body: {
      content: {
        "application/json": { schema: refreshTokenSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Token renewed",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: authResponseSchema,
          }),
        },
      },
    },
    401: { description: "Invalid or expired refresh token" },
  },
});

const logoutRoute = createRoute({
  method: "post",
  path: "/auth/logout",
  tags: ["Auth"],
  summary: "User Logout",
  description: "Revokes the refresh token in identity-api (idempotent).",
  request: {
    body: {
      content: {
        "application/json": { schema: logoutSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Logout successful",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            message: z.string(),
          }),
        },
      },
    },
  },
});

export const authRoutes = {
  login: loginRoute,
  refresh: refreshRoute,
  renew: renewRoute,
  logout: logoutRoute,
};

export const authHandlers = {
  login: controller.login,
  refresh: controller.refresh,
  renew: controller.refresh,
  logout: controller.logout,
};
