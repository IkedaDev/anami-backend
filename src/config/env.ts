import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().min(1).optional()
);

const uuidItemSchema = z.string().uuid("Cada ID en IKEDA_HOTEL_SERVICE_IDS debe ser un UUID válido");

const hotelServiceIdsSchema = z
  .string()
  .min(1, "IKEDA_HOTEL_SERVICE_IDS is required")
  .transform((raw) =>
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
  )
  .pipe(
    z
      .array(uuidItemSchema)
      .min(1, "IKEDA_HOTEL_SERVICE_IDS debe contener al menos un UUID")
  );

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PUBLIC_PATH: z.string().default(""),
  IKEDA_API_URL: z
    .string()
    .url("IKEDA_API_URL must be a valid URL")
    .transform((url) => url.replace(/\/+$/, "")),
  IKEDA_TENANT_SLUG: z.string().min(1, "IKEDA_TENANT_SLUG is required"),
  IKEDA_PUBLIC_API_KEY: z.string().min(1, "IKEDA_PUBLIC_API_KEY is required"),
  IKEDA_DEFAULT_CALENDAR_ID: z
    .string()
    .uuid("IKEDA_DEFAULT_CALENDAR_ID must be a valid UUID"),
  IKEDA_HOTEL_SERVICE_IDS: hotelServiceIdsSchema,
  IKEDA_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  LOGGER_SERVICE_URL: optionalNonEmptyString,
  LOGGER_API_KEY: optionalNonEmptyString,
  CORS_ALLOWED_ORIGINS: optionalNonEmptyString,
});

export type AppConfig = z.infer<typeof envSchema>;

let cachedConfig: AppConfig | null = null;
let workerEnvRef: Record<string, unknown> | null = null;

function getProcessEnv(): Record<string, unknown> {
  if (typeof process !== "undefined" && process.env) {
    return process.env;
  }
  return {};
}

export function setWorkerEnv(rawEnv: object | undefined): void {
  if (!rawEnv) {
    return;
  }
  const nextEnv = rawEnv as Record<string, unknown>;
  if (workerEnvRef !== nextEnv) {
    workerEnvRef = nextEnv;
    cachedConfig = null;
  }
}

export function getOptionalRuntimeVar(key: string): string | undefined {
  const source = workerEnvRef ?? getProcessEnv();
  const value = source[key];
  return typeof value === "string" ? value : undefined;
}

export function getEnv(): AppConfig {
  const rawEnv = workerEnvRef ?? getProcessEnv();
  const isTest = rawEnv["NODE_ENV"] === "test";

  if (cachedConfig && !isTest) {
    return cachedConfig;
  }

  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  if (!isTest) {
    cachedConfig = parsed.data;
  }

  return parsed.data;
}

export function resetEnvCache(): void {
  cachedConfig = null;
  workerEnvRef = null;
}
