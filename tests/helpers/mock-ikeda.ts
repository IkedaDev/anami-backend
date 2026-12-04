import { vi } from "vitest";
import { resetEnvCache } from "../../src/config/env";

export const TEST_IDS = {
  clientId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  serviceDescontracturanteId: "41831bfe-bf2b-4a8f-8588-8ffd7741d3bc",
  serviceMixtoId: "3976d400-cf1c-4755-b0b3-974afa3ff84d",
  serviceHotel20Id: "22222222-2222-4222-8222-222222222222",
  serviceHotel40Id: "33333333-3333-4333-8333-333333333333",
  eventId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  bookingId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  tenantId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  userId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
};

export const TEST_ENV = {
  NODE_ENV: "test",
  PORT: "3000",
  IKEDA_API_URL: "http://ikeda-mock.local:8080",
  IKEDA_TENANT_SLUG: "anami",
  IKEDA_PUBLIC_API_KEY: "ik_test_public_key_12345",
  IKEDA_DEFAULT_CALENDAR_ID: "11111111-1111-4111-8111-111111111111",
  IKEDA_HOTEL_SERVICE_IDS: `${TEST_IDS.serviceHotel20Id},${TEST_IDS.serviceHotel40Id}`,
  IKEDA_TIMEOUT_MS: "5000",
};

export const FAKE_JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.signature123";

export function applyTestEnv(): void {
  Object.assign(process.env, TEST_ENV);
  resetEnvCache();
}

export interface RecordedFetchCall {
  method: string;
  url: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface MockResponseSpec {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export type MockHandler = (
  call: RecordedFetchCall
) => MockResponseSpec | Promise<MockResponseSpec>;

export function installFetchMock(handler: MockHandler) {
  const calls: RecordedFetchCall[] = [];

  const mockFn = vi.fn(
    async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const urlStr = typeof input === "string" ? input : input.toString();
      const parsedUrl = new URL(urlStr);
      const method = (init?.method ?? "GET").toUpperCase();

      const headers: Record<string, string> = {};
      if (init?.headers) {
        const h = new Headers(init.headers);
        h.forEach((value, key) => {
          headers[key.toLowerCase()] = value;
        });
      }

      let body: unknown = undefined;
      if (typeof init?.body === "string") {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }

      const record: RecordedFetchCall = {
        method,
        url: urlStr,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        headers,
        body,
      };
      calls.push(record);

      const spec = await handler(record);
      const responseHeaders = new Headers({
        "content-type": "application/json",
        ...(spec.headers ?? {}),
      });

      if (spec.status === 204) {
        return new Response(null, { status: 204, headers: responseHeaders });
      }

      return new Response(JSON.stringify(spec.body ?? {}), {
        status: spec.status,
        headers: responseHeaders,
      });
    }
  );

  vi.stubGlobal("fetch", mockFn);

  return { calls, mockFn };
}

export function ikedaOk<T>(data: T, status = 200): MockResponseSpec {
  return {
    status,
    body: {
      success: true,
      data,
      timestamp: new Date().toISOString(),
    },
  };
}

export function ikedaPaginated<T>(
  data: T[],
  pagination: {
    page: number;
    limit: number;
    total_items: number;
    total_pages: number;
    has_next_page: boolean;
    has_prev_page: boolean;
  }
): MockResponseSpec {
  return {
    status: 200,
    body: {
      success: true,
      data,
      pagination,
      timestamp: new Date().toISOString(),
    },
  };
}

export function ikedaError(
  status: number,
  message: string,
  data: unknown = null
): MockResponseSpec {
  return {
    status,
    body: {
      success: false,
      message,
      data,
      timestamp: new Date().toISOString(),
    },
  };
}
