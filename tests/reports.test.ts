import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/server";
import {
  applyTestEnv,
  FAKE_JWT,
  ikedaError,
  ikedaPaginated,
  installFetchMock,
  TEST_IDS,
} from "./helpers/mock-ikeda";

describe("Financial Reports Module (multi-page aggregation)", () => {
  beforeEach(() => {
    applyTestEnv();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("GET /v1/reports/financial traverses all pages and aggregates shares by locationType", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/bookings/v1/bookings/search") {
        const body = call.body as { pagination?: { page?: number } };
        const page = body.pagination?.page ?? 1;

        if (page === 1) {
          return ikedaPaginated(
            [
              {
                id: "10000000-0000-4000-8000-000000000001",
                tenant_id: TEST_IDS.tenantId,
                booking_code: "BK-1",
                client_id: TEST_IDS.clientId,
                total_price: 17000,
                status: "COMPLETED",
                metadata: {
                  location_type: "PARTICULAR",
                  anami_share: 17000,
                  hotel_share: 0,
                },
              },
              {
                id: "10000000-0000-4000-8000-000000000002",
                tenant_id: TEST_IDS.tenantId,
                booking_code: "BK-2",
                client_id: TEST_IDS.clientId,
                total_price: 25000,
                status: "COMPLETED",
                metadata: {
                  location_type: "HOTEL",
                  anami_share: 17000,
                  hotel_share: 8000,
                },
              },
            ],
            {
              page: 1,
              limit: 100,
              total_items: 3,
              total_pages: 2,
              has_next_page: true,
              has_prev_page: false,
            }
          );
        }

        return ikedaPaginated(
          [
            {
              id: "10000000-0000-4000-8000-000000000003",
              tenant_id: TEST_IDS.tenantId,
              booking_code: "BK-3",
              client_id: TEST_IDS.clientId,
              total_price: 15000,
              status: "COMPLETED",
              metadata: {
                location_type: "HOTEL",
                anami_share: 11000,
                hotel_share: 4000,
              },
            },
          ],
          {
            page: 2,
            limit: 100,
            total_items: 3,
            total_pages: 2,
            has_next_page: false,
            has_prev_page: true,
          }
        );
      }

      return ikedaError(404, "Not found");
    });

    const res = await app.request(
      "/v1/reports/financial?from=2026-12-01T00:00:00Z&to=2026-12-31T23:59:59Z",
      {
        headers: { Authorization: `Bearer ${FAKE_JWT}` },
      }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.totalAppointments).toBe(3);
    expect(json.data.totalPrice).toBe(57000);
    expect(json.data.anamiShare).toBe(45000);
    expect(json.data.hotelShare).toBe(12000);
    expect(json.data.truncated).toBe(false);
    expect(json.data.byLocationType.PARTICULAR).toEqual({
      count: 1,
      totalPrice: 17000,
      anamiShare: 17000,
      hotelShare: 0,
    });
    expect(json.data.byLocationType.HOTEL).toEqual({
      count: 2,
      totalPrice: 40000,
      anamiShare: 28000,
      hotelShare: 12000,
    });

    // Verified 2 paginated calls, both using Bearer JWT and NEVER X-Api-Key
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
      expect(c.headers["x-api-key"]).toBeUndefined();
    }
  });
});
