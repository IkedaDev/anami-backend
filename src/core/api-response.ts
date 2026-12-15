import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { IkedaApiError, toContentfulStatus } from "../infrastructure/ikeda/ikeda.errors";
import type { PaginationMeta } from "./pagination";
import type { AppEnv } from "./types";

export interface IApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: PaginationMeta;
  timestamp: string;
}

export interface IPaginatedApiResponse<T> extends IApiResponse<T> {
  meta: PaginationMeta;
}

export class ApiResponse {
  static success<T, S extends ContentfulStatusCode = 200>(
    c: Context<AppEnv>,
    data: T,
    message = "Success",
    status: S = 200 as S
  ) {
    return c.json<IApiResponse<T>, S>(
      {
        success: true,
        message,
        data,
        timestamp: new Date().toISOString(),
      },
      status
    );
  }

  static successPaginated<T, S extends ContentfulStatusCode = 200>(
    c: Context<AppEnv>,
    paginatedData: { data: T; meta: PaginationMeta },
    message = "Success",
    status: S = 200 as S
  ) {
    return c.json<IPaginatedApiResponse<T>, S>(
      {
        success: true,
        message,
        data: paginatedData.data,
        meta: paginatedData.meta,
        timestamp: new Date().toISOString(),
      },
      status
    );
  }

  static error<S extends ContentfulStatusCode = 400>(
    c: Context<AppEnv>,
    message: string,
    errors: unknown = null,
    status: S = 400 as S
  ) {
    c.set("failureDetails", {
      errorMessage: message,
      errorTrace: errors,
      status,
    });

    return c.json<IApiResponse<unknown>, S>(
      {
        success: false,
        message,
        data: errors,
        timestamp: new Date().toISOString(),
      },
      status
    );
  }

  static handleError(
    c: Context<AppEnv>,
    error: unknown,
    fallbackMessage = "Error interno del servidor"
  ) {
    if (error instanceof IkedaApiError) {
      return ApiResponse.error(c, error.message, error.details, error.status);
    }

    if (error instanceof HTTPException) {
      return ApiResponse.error(
        c,
        error.message,
        null,
        toContentfulStatus(error.status)
      );
    }

    const detail = error instanceof Error ? error.message : null;
    return ApiResponse.error(c, fallbackMessage, detail, 500);
  }
}
