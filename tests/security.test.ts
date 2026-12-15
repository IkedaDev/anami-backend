import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/server";
import {
  applyTestEnv,
  FAKE_JWT,
  ikedaPaginated,
  installFetchMock,
  TEST_ENV,
} from "./helpers/mock-ikeda";

describe("Security Controls (Credential Separation, UUID 422, Request-Id)", () => {
  beforeEach(() => {
    applyTestEnv();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects unauthenticated access to private routes (GET /v1/appointments, /v1/clients, /v1/reports/financial)", async () => {
    const routes = [
      "/v1/appointments",
      "/v1/clients",
      "/v1/reports/financial?from=2026-12-01T00:00:00Z&to=2026-12-31T23:59:59Z",
    ];

    for (const route of routes) {
      const res = await app.request(route);
      expect(res.status).toBe(401);
    }
  });

  it("private routes NEVER send X-Api-Key and ALWAYS forward Bearer JWT + X-Request-Id", async () => {
    const { calls } = installFetchMock(() =>
      ikedaPaginated([], {
        page: 1,
        limit: 100,
        total_items: 0,
        total_pages: 0,
        has_next_page: false,
        has_prev_page: false,
      })
    );

    const res = await app.request("/v1/clients?q=juan", {
      headers: {
        Authorization: `Bearer ${FAKE_JWT}`,
        "X-Request-Id": "req-trace-123",
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req-trace-123");
    expect(calls).toHaveLength(1);
    expect(calls[0].headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
    expect(calls[0].headers["x-api-key"]).toBeUndefined();
    expect(calls[0].headers["x-request-id"]).toBe("req-trace-123");
  });

  it("public route GET /v1/services uses X-Api-Key and NEVER sends Authorization", async () => {
    const { calls } = installFetchMock(() =>
      ikedaPaginated([], {
        page: 1,
        limit: 100,
        total_items: 0,
        total_pages: 0,
        has_next_page: false,
        has_prev_page: false,
      })
    );

    const res = await app.request("/v1/services");

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].headers["x-api-key"]).toBe(TEST_ENV.IKEDA_PUBLIC_API_KEY);
    expect(calls[0].headers["authorization"]).toBeUndefined();
  });

  it("returns 422 on invalid UUID in path params or body", async () => {
    const resClient = await app.request("/v1/clients/0vic6sjo1lhksxadts6462", {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });
    expect(resClient.status).toBe(422);

    const resAppt = await app.request("/v1/appointments/not-a-valid-uuid", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });
    expect(resAppt.status).toBe(422);

    const resCreate = await app.request("/v1/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        clientId: "legacy-firebase-id",
        startsAt: "2026-12-10T14:00:00.000Z",
        serviceIds: ["41831bfe-bf2b-4a8f-8588-8ffd7741d3bc"],
        locationType: "PARTICULAR",
      }),
    });
    expect(resCreate.status).toBe(422);
  });
});
