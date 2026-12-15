import { getOptionalRuntimeVar } from "../config/env";

interface LogPayload {
  level: "INFO" | "WARN" | "ERROR";
  message: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export const sendRemoteLog = (payload: LogPayload): Promise<void> | null => {
  const url = getOptionalRuntimeVar("LOGGER_SERVICE_URL");
  const apiKey = getOptionalRuntimeVar("LOGGER_API_KEY");

  if (!url || !apiKey) {
    return null;
  }

  const rawEnv = getOptionalRuntimeVar("NODE_ENV") || "development";
  const environment = rawEnv.toUpperCase();

  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      projectId: "anami-backend",
      environment,
      level: payload.level,
      message: payload.message,
      metadata: payload.metadata,
      ip: payload.ip,
    }),
    signal: AbortSignal.timeout(3000),
  })
    .then(() => undefined)
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Error enviando log remoto:", msg);
    });
};
