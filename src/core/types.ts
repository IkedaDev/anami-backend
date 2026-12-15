import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

export interface FailureDetails {
  errorMessage: string;
  errorTrace: unknown;
  status: number;
}

export interface AppVariables {
  requestId: string;
  accessToken?: string;
  failureDetails?: FailureDetails;
}

export type AppEnv = {
  Variables: AppVariables;
};

export function requireAccessToken(c: Context<AppEnv>): string {
  const token = c.get("accessToken");
  if (!token) {
    throw new HTTPException(401, {
      message: "No autorizado. Token faltante.",
    });
  }
  return token;
}
