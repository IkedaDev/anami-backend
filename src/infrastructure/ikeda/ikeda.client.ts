import { getEnv } from "../../config/env";
import { assertValidUuid } from "../../core/validators";
import { IkedaApiError } from "./ikeda.errors";
import type {
  IkedaApiResponse,
  IkedaAuthTokenResponse,
  IkedaBooking,
  IkedaCalendar,
  IkedaCatalogItem,
  IkedaClient,
  IkedaClientTag,
  IkedaCreateBookingCommand,
  IkedaCreateClientCommand,
  IkedaCreateEventCommand,
  IkedaCriteria,
  IkedaEvent,
  IkedaEventInstance,
  IkedaHealthData,
  IkedaLoginCommand,
  IkedaLogoutCommand,
  IkedaPaginatedResponse,
  IkedaRefreshCommand,
  IkedaUpdateBookingCommand,
  IkedaUpdateBookingStatusCommand,
  IkedaUpdateClientCommand,
  IkedaUpdateEventCommand,
} from "./ikeda.types";

export type IkedaAuth =
  | { type: "bearer"; token: string }
  | { type: "apiKey" }
  | { type: "none" };

export interface IkedaRequestContext {
  auth: IkedaAuth;
  requestId?: string;
  idempotencyKey?: string;
}

interface RawErrorEnvelope {
  success?: boolean;
  message?: string;
  data?: unknown;
}

function encodePathParam(value: string): string {
  return encodeURIComponent(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export class IkedaHttpClient {
  private async request<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    ctx: IkedaRequestContext,
    body?: unknown
  ): Promise<T> {
    const env = getEnv();
    const url = `${env.IKEDA_API_URL}${path}`;

    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (ctx.requestId) {
      headers["X-Request-Id"] = ctx.requestId;
    }

    if (ctx.idempotencyKey) {
      headers["Idempotency-Key"] = ctx.idempotencyKey;
    }

    // Strict credential separation: NEVER send Authorization and X-Api-Key together
    if (ctx.auth.type === "bearer") {
      headers["Authorization"] = `Bearer ${ctx.auth.token}`;
    } else if (ctx.auth.type === "apiKey") {
      headers["X-Api-Key"] = env.IKEDA_PUBLIC_API_KEY;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(env.IKEDA_TIMEOUT_MS),
      });
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw new IkedaApiError(
          504,
          "Tiempo de espera agotado al comunicarse con Ikeda Platform.",
          null,
          ctx.requestId
        );
      }
      throw new IkedaApiError(
        502,
        "No se pudo conectar con Ikeda Platform.",
        null,
        ctx.requestId
      );
    }

    const responseRequestId =
      response.headers.get("x-request-id") ?? ctx.requestId;

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get("content-type") ?? "";
    let parsedBody: unknown = null;

    if (contentType.includes("application/json")) {
      try {
        parsedBody = await response.json();
      } catch {
        parsedBody = null;
      }
    } else {
      const text = await response.text().catch(() => "");
      parsedBody = text || null;
    }

    if (!response.ok) {
      const errorBody: RawErrorEnvelope = isRecord(parsedBody)
        ? (parsedBody as RawErrorEnvelope)
        : {};
      const message =
        typeof errorBody.message === "string" && errorBody.message.length > 0
          ? errorBody.message
          : `Error desde Ikeda Platform (${response.status})`;
      const details = errorBody.data ?? null;

      throw new IkedaApiError(
        response.status,
        message,
        details,
        responseRequestId
      );
    }

    return parsedBody as T;
  }

  // --- Health ---

  async health(requestId?: string): Promise<IkedaApiResponse<IkedaHealthData>> {
    return this.request<IkedaApiResponse<IkedaHealthData>>("GET", "/health", {
      auth: { type: "none" },
      requestId,
    });
  }

  // --- Identity API (/identity) ---

  async login(
    payload: IkedaLoginCommand,
    requestId?: string
  ): Promise<IkedaApiResponse<IkedaAuthTokenResponse>> {
    return this.request<IkedaApiResponse<IkedaAuthTokenResponse>>(
      "POST",
      "/identity/v1/auth/login",
      { auth: { type: "none" }, requestId },
      payload
    );
  }

  async refreshToken(
    payload: IkedaRefreshCommand,
    requestId?: string
  ): Promise<IkedaApiResponse<IkedaAuthTokenResponse>> {
    return this.request<IkedaApiResponse<IkedaAuthTokenResponse>>(
      "POST",
      "/identity/v1/auth/refresh",
      { auth: { type: "none" }, requestId },
      payload
    );
  }

  async logout(
    payload: IkedaLogoutCommand,
    requestId?: string
  ): Promise<IkedaApiResponse<null>> {
    return this.request<IkedaApiResponse<null>>(
      "POST",
      "/identity/v1/auth/logout",
      { auth: { type: "none" }, requestId },
      payload
    );
  }

  // --- CRM API (/crm) ---

  async searchClients(
    criteria: IkedaCriteria,
    ctx: IkedaRequestContext
  ): Promise<IkedaPaginatedResponse<IkedaClient>> {
    return this.request<IkedaPaginatedResponse<IkedaClient>>(
      "POST",
      "/crm/v1/clients/search",
      ctx,
      criteria
    );
  }

  async getClient(
    id: string,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaClient>> {
    assertValidUuid(id, "id");
    return this.request<IkedaApiResponse<IkedaClient>>(
      "GET",
      `/crm/v1/clients/${encodePathParam(id)}`,
      ctx
    );
  }

  async createClient(
    payload: IkedaCreateClientCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaClient>> {
    return this.request<IkedaApiResponse<IkedaClient>>(
      "POST",
      "/crm/v1/clients",
      ctx,
      payload
    );
  }

  async updateClient(
    id: string,
    payload: IkedaUpdateClientCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaClient>> {
    assertValidUuid(id, "id");
    return this.request<IkedaApiResponse<IkedaClient>>(
      "PATCH",
      `/crm/v1/clients/${encodePathParam(id)}`,
      ctx,
      payload
    );
  }

  async listClientTags(
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaClientTag[]>> {
    return this.request<IkedaApiResponse<IkedaClientTag[]>>(
      "GET",
      "/crm/v1/tags",
      ctx
    );
  }

  // --- Catalog API (/catalog) ---

  async searchCatalogItems(
    criteria: IkedaCriteria,
    ctx: IkedaRequestContext
  ): Promise<IkedaPaginatedResponse<IkedaCatalogItem>> {
    return this.request<IkedaPaginatedResponse<IkedaCatalogItem>>(
      "POST",
      "/catalog/v1/items/search",
      ctx,
      criteria
    );
  }

  async getCatalogItemsBatch(
    ids: string[],
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaCatalogItem[]>> {
    for (const id of ids) {
      assertValidUuid(id, "serviceIds");
    }
    return this.request<IkedaApiResponse<IkedaCatalogItem[]>>(
      "POST",
      "/catalog/v1/items/batch",
      ctx,
      { ids }
    );
  }

  // --- Events API (/events) ---

  async getCalendar(
    id: string,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaCalendar>> {
    assertValidUuid(id, "calendar_id");
    return this.request<IkedaApiResponse<IkedaCalendar>>(
      "GET",
      `/events/v1/calendars/${encodePathParam(id)}`,
      ctx
    );
  }

  async listEvents(
    params: { calendar_id: string; starts_at: string; ends_at: string },
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaEventInstance[]>> {
    assertValidUuid(params.calendar_id, "calendar_id");
    const qs = new URLSearchParams({
      calendar_id: params.calendar_id,
      starts_at: params.starts_at,
      ends_at: params.ends_at,
    });
    return this.request<IkedaApiResponse<IkedaEventInstance[]>>(
      "GET",
      `/events/v1/events?${qs.toString()}`,
      ctx
    );
  }

  async createEvent(
    payload: IkedaCreateEventCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaEvent>> {
    assertValidUuid(payload.calendar_id, "calendar_id");
    return this.request<IkedaApiResponse<IkedaEvent>>(
      "POST",
      "/events/v1/events",
      ctx,
      payload
    );
  }

  async updateEvent(
    id: string,
    payload: IkedaUpdateEventCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaEvent>> {
    assertValidUuid(id, "event_id");
    return this.request<IkedaApiResponse<IkedaEvent>>(
      "PATCH",
      `/events/v1/events/${encodePathParam(id)}`,
      ctx,
      payload
    );
  }

  async deleteEvent(id: string, ctx: IkedaRequestContext): Promise<void> {
    assertValidUuid(id, "event_id");
    await this.request<unknown>(
      "DELETE",
      `/events/v1/events/${encodePathParam(id)}`,
      ctx
    );
  }

  // --- Bookings API (/bookings) ---

  async searchBookings(
    criteria: IkedaCriteria,
    ctx: IkedaRequestContext
  ): Promise<IkedaPaginatedResponse<IkedaBooking>> {
    return this.request<IkedaPaginatedResponse<IkedaBooking>>(
      "POST",
      "/bookings/v1/bookings/search",
      ctx,
      criteria
    );
  }

  async getBooking(
    id: string,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaBooking>> {
    assertValidUuid(id, "id");
    return this.request<IkedaApiResponse<IkedaBooking>>(
      "GET",
      `/bookings/v1/bookings/${encodePathParam(id)}`,
      ctx
    );
  }

  async createBooking(
    payload: IkedaCreateBookingCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaBooking>> {
    assertValidUuid(payload.client_id, "client_id");
    return this.request<IkedaApiResponse<IkedaBooking>>(
      "POST",
      "/bookings/v1/bookings",
      ctx,
      payload
    );
  }

  async updateBooking(
    id: string,
    payload: IkedaUpdateBookingCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaBooking>> {
    assertValidUuid(id, "id");
    return this.request<IkedaApiResponse<IkedaBooking>>(
      "PATCH",
      `/bookings/v1/bookings/${encodePathParam(id)}`,
      ctx,
      payload
    );
  }

  async updateBookingStatus(
    id: string,
    payload: IkedaUpdateBookingStatusCommand,
    ctx: IkedaRequestContext
  ): Promise<IkedaApiResponse<IkedaBooking>> {
    assertValidUuid(id, "id");
    return this.request<IkedaApiResponse<IkedaBooking>>(
      "PATCH",
      `/bookings/v1/bookings/${encodePathParam(id)}/status`,
      ctx,
      payload
    );
  }
}

export const ikedaClient = new IkedaHttpClient();
