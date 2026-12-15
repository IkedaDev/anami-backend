import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/server";
import {
  applyTestEnv,
  FAKE_JWT,
  ikedaError,
  ikedaOk,
  ikedaPaginated,
  installFetchMock,
  TEST_IDS,
} from "./helpers/mock-ikeda";

const mockClient = {
  id: TEST_IDS.clientId,
  tenant_id: TEST_IDS.tenantId,
  full_name: "Juan Alfaro",
  email: "juan@example.com",
  phone: "+56912345678",
  tax_id: "19158143-1",
  address: "Av. Alemania 123",
  notes: "Prefiere masaje suave",
  external_user_id: null,
  is_active: true,
  tags: ["VIP", "Frecuente"],
  metadata: {},
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  deleted_at: null,
};

describe("Clients & Client Tags", () => {
  beforeEach(() => {
    applyTestEnv();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("GET /v1/clients/tags returns 200 with mapped tags and forwards Bearer only (no X-Api-Key)", async () => {
    const tag1Id = "10000000-0000-4000-8000-000000000001";
    const tag2Id = "10000000-0000-4000-8000-000000000002";

    const { calls } = installFetchMock((call) => {
      if (call.method === "GET" && call.path === "/crm/v1/tags") {
        return ikedaOk([
          {
            id: tag1Id,
            tenant_id: TEST_IDS.tenantId,
            name: "VIP",
            tone: "amber",
            created_at: "2026-12-01T10:00:00Z",
            updated_at: "2026-12-02T10:00:00Z",
          },
          {
            id: tag2Id,
            tenant_id: TEST_IDS.tenantId,
            name: "Frecuente",
            tone: "green",
            created_at: "2026-12-03T10:00:00Z",
            updated_at: "2026-12-03T10:00:00Z",
          },
        ]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/clients/tags", {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual([
      {
        id: tag1Id,
        name: "VIP",
        tone: "amber",
        createdAt: "2026-12-01T10:00:00Z",
        updatedAt: "2026-12-02T10:00:00Z",
      },
      {
        id: tag2Id,
        name: "Frecuente",
        tone: "green",
        createdAt: "2026-12-03T10:00:00Z",
        updatedAt: "2026-12-03T10:00:00Z",
      },
    ]);

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].path).toBe("/crm/v1/tags");
    expect(calls[0].headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
    expect(calls[0].headers["x-api-key"]).toBeUndefined();
  });

  it("GET /v1/clients/tags returns 401 without Bearer token and never calls crm-api", async () => {
    const { calls } = installFetchMock(() =>
      ikedaError(500, "Should not reach ikeda-monolith")
    );

    const res = await app.request("/v1/clients/tags");

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("POST /v1/clients and PATCH /v1/clients/:id accept and return tags[]", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/crm/v1/clients") {
        const body = call.body as Record<string, unknown>;
        return ikedaOk(
          {
            ...mockClient,
            tags: body.tags ?? [],
          },
          201
        );
      }
      if (
        call.method === "PATCH" &&
        call.path === `/crm/v1/clients/${TEST_IDS.clientId}`
      ) {
        const body = call.body as Record<string, unknown>;
        return ikedaOk({
          ...mockClient,
          tags: body.tags ?? [],
        });
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const createRes = await app.request("/v1/clients", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        fullName: "Juan Alfaro",
        tags: ["VIP"],
      }),
    });

    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.data.tags).toEqual(["VIP"]);

    const updateRes = await app.request(`/v1/clients/${TEST_IDS.clientId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        tags: ["VIP", "Frecuente"],
      }),
    });

    expect(updateRes.status).toBe(200);
    const updatedJson = await updateRes.json();
    expect(updatedJson.data.tags).toEqual(["VIP", "Frecuente"]);

    expect((calls[0].body as Record<string, unknown>).tags).toEqual(["VIP"]);
    expect((calls[1].body as Record<string, unknown>).tags).toEqual([
      "VIP",
      "Frecuente",
    ]);
  });

  it("GET /v1/clients filters by tag using valid FilterGroup Criteria and returns tags[]", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/crm/v1/clients/search") {
        return ikedaPaginated([mockClient], {
          page: 1,
          limit: 100,
          total_items: 1,
          total_pages: 1,
          has_next_page: false,
          has_prev_page: false,
        });
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/clients?q=Juan&tag=VIP", {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].tags).toEqual(["VIP", "Frecuente"]);

    expect(calls[0].body).toEqual({
      filter: {
        and: [
          {
            or: [
              { field: "full_name", operator: "contains", value: "Juan" },
              { field: "tax_id", operator: "contains", value: "Juan" },
              { field: "email", operator: "contains", value: "Juan" },
            ],
          },
          { field: "tags", operator: "contains", value: "VIP" },
        ],
      },
      orderBy: [{ field: "full_name", direction: "asc" }],
      pagination: { page: 1, limit: 100 },
    });
  });
});
