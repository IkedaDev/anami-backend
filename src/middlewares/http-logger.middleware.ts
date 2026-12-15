import { createMiddleware } from "hono/factory";
import { sendRemoteLog } from "../core/remote-logger";
import type { AppEnv } from "../core/types";

const SENSITIVE_KEYS = new Set([
  "password",
  "current_password",
  "new_password",
  "token",
  "access_token",
  "refresh_token",
  "refreshtoken",
  "authorization",
  "x-api-key",
]);

function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactSensitive);
  }
  if (typeof value === "object" && value !== null) {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        output[key] = "[REDACTED]";
      } else {
        output[key] = redactSensitive(val);
      }
    }
    return output;
  }
  return value;
}

export const httpLogger = createMiddleware<AppEnv>(async (c, next) => {
  const start = Date.now();
  const { method, path } = c.req;

  // Propagate or generate X-Request-Id
  const incomingRequestId = c.req.header("x-request-id")?.trim();
  const requestId =
    incomingRequestId && incomingRequestId.length <= 128
      ? incomingRequestId
      : crypto.randomUUID();
  c.set("requestId", requestId);

  let capturedBody: unknown = undefined;

  if (["POST", "PUT", "PATCH"].includes(method)) {
    try {
      if (c.req.header("content-type")?.includes("application/json")) {
        const reqClone = c.req.raw.clone();
        capturedBody = redactSensitive(await reqClone.json());
      }
    } catch {
      capturedBody = "Error parsing body or invalid JSON";
    }
  }

  await next();

  c.header("X-Request-Id", requestId);

  const durationMs = Date.now() - start;
  const status = c.res.status;
  const ip =
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    c.req.header("x-real-ip") ||
    "unknown";

  if (status < 400) {
    return;
  }

  const level: "WARN" | "ERROR" = status >= 500 ? "ERROR" : "WARN";
  const failureDetails = c.get("failureDetails");

  const queryParams = c.req.query();
  const pathParams = c.req.param();

  const requestContext = {
    body: capturedBody,
    query:
      Object.keys(queryParams).length > 0
        ? redactSensitive(queryParams)
        : undefined,
    params: Object.keys(pathParams).length > 0 ? pathParams : undefined,
  };

  let logMessage = `${method} ${path} - ${status}`;
  if (failureDetails) {
    logMessage += ` | ${failureDetails.errorMessage}`;
  }

  const logPromise = sendRemoteLog({
    level,
    message: logMessage,
    ip,
    metadata: {
      requestId,
      method,
      path,
      statusCode: status,
      latency: durationMs,
      userAgent: c.req.header("user-agent"),
      requestInput: requestContext,
      errorDetails: failureDetails?.errorTrace,
    },
  });

  if (logPromise) {
    try {
      c.executionCtx.waitUntil(logPromise);
    } catch {
      // Outside Cloudflare Workers (Node / Vitest), executionCtx is unavailable.
    }
  }
});
