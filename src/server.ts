import { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { getOptionalRuntimeVar } from "./config/env";
import type { AppEnv } from "./core/types";
import { ApiResponse } from "./core/api-response";
import { httpLogger } from "./middlewares/http-logger.middleware";
import v1 from "./routes/v1";

const app = new OpenAPIHono<AppEnv>();
app.onError((err, c) => ApiResponse.handleError(c, err));
const publicPath = getOptionalRuntimeVar("API_PUBLIC_PATH") || "";

const defaultOrigins = [
  "https://anami.ikedadev.com",
  "https://temucomasajes.cl",
  "https://qa.temucomasajes.cl",
  "http://localhost:4321",
];

app.use(
  "/*",
  cors({
    origin: (origin) => {
      const extra = (getOptionalRuntimeVar("CORS_ALLOWED_ORIGINS") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const whitelist = [...defaultOrigins, ...extra];

      if (!origin) return "*";
      if (whitelist.includes(origin)) {
        return origin;
      }
      return null;
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
      "X-Request-Id",
    ],
    exposeHeaders: ["Content-Length", "X-Request-Id"],
    maxAge: 600,
    credentials: true,
  })
);

if (getOptionalRuntimeVar("NODE_ENV") !== "test") {
  app.use(logger());
}
app.use("/*", httpLogger);

app.route("/v1", v1);

app.openAPIRegistry.registerComponent("securitySchemes", "BearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
  description: "JWT access token obtenido desde POST /v1/auth/login",
});

app.doc("/doc", {
  openapi: "3.0.0",
  info: {
    version: "2.0.0",
    title: "Anami Masoterapia BFF API",
    description:
      "BFF stateless para la App Mobile de Anami Masoterapia sobre ikedadev-platform",
  },
  servers: [
    {
      url: `${publicPath}`,
      description: "Servidor Principal",
    },
  ],
  security: [{ BearerAuth: [] }],
});

app.get(
  "/reference",
  swaggerUI({
    url: `${publicPath}/doc`,
    persistAuthorization: true,
  })
);

export default app;
