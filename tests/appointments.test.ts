import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/server";
import {
  applyTestEnv,
  FAKE_JWT,
  ikedaError,
  ikedaOk,
  ikedaPaginated,
  installFetchMock,
  TEST_ENV,
  TEST_IDS,
} from "./helpers/mock-ikeda";

const mockClient = {
  id: TEST_IDS.clientId,
  tenant_id: TEST_IDS.tenantId,
  full_name: "Juan Alfaro",
  email: "juan@example.com",
  phone: "+56912345678",
  tax_id: "19158143-1",
  address: null,
  notes: null,
  external_user_id: null,
  is_active: true,
  tags: [],
  metadata: {},
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  deleted_at: null,
};

const mockCatalogItem = {
  id: TEST_IDS.serviceDescontracturanteId,
  tenant_id: TEST_IDS.tenantId,
  category_id: null,
  sku: null,
  name: "Masaje Descontracturante",
  description: "Alivio muscular profundo",
  image_url: null,
  gallery_urls: [],
  base_price: 17000,
  currency: "CLP",
  tax_rate_bps: 0,
  tax_included: true,
  item_type: "SERVICE",
  duration_minutes: 40,
  buffer_minutes: 0,
  is_active: true,
  metadata: {},
  variants: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  deleted_at: null,
};

describe("Appointments Orchestration, Compensation & Availability", () => {
  beforeEach(() => {
    applyTestEnv();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POST /v1/appointments orchestrates catalog batch -> events -> bookings with Idempotency-Key", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "GET" && call.path === `/crm/v1/clients/${TEST_IDS.clientId}`) {
        return ikedaOk(mockClient);
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockCatalogItem]);
      }
      if (call.method === "POST" && call.path === "/events/v1/events") {
        return ikedaOk(
          {
            id: TEST_IDS.eventId,
            tenant_id: TEST_IDS.tenantId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita - Juan Alfaro",
            description: null,
            time_range: {
              starts_at: "2026-12-10T14:00:00.000Z",
              ends_at: "2026-12-10T14:40:00.000Z",
            },
            timezone: "America/Santiago",
            rrule: null,
            status: "CONFIRMED",
            external_resource_id: null,
            metadata: {},
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      if (call.method === "POST" && call.path === "/bookings/v1/bookings") {
        const body = call.body as Record<string, unknown>;
        return ikedaOk(
          {
            id: TEST_IDS.bookingId,
            tenant_id: TEST_IDS.tenantId,
            booking_code: "BK-20261210-abcd1234",
            client_id: TEST_IDS.clientId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            event_id: TEST_IDS.eventId,
            starts_at: body.starts_at,
            ends_at: body.ends_at,
            timezone: "America/Santiago",
            status: "SCHEDULED",
            subtotal: 17000,
            tax_total: 0,
            total_price: 17000,
            total_duration_minutes: 40,
            currency: "CLP",
            notes: "Test note",
            cancellation_reason: null,
            cancelled_at: null,
            completed_at: null,
            metadata: body.metadata,
            created_by: TEST_IDS.userId,
            updated_by: null,
            items: [
              {
                id: "99999999-9999-4999-8999-999999999999",
                catalog_item_id: TEST_IDS.serviceDescontracturanteId,
                variant_id: null,
                sku_snapshot: null,
                name_snapshot: "Masaje Descontracturante",
                quantity: 1,
                unit_price_snapshot: 17000,
                duration_minutes_snapshot: 40,
                buffer_minutes_snapshot: 0,
                metadata: {},
              },
            ],
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
        "Idempotency-Key": "idem-key-001",
      },
      body: JSON.stringify({
        clientId: TEST_IDS.clientId,
        serviceIds: [TEST_IDS.serviceDescontracturanteId],
        startsAt: "2026-12-10T14:00:00.000Z",
        locationType: "PARTICULAR",
        notes: "Test note",
      }),
    });

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.totalPrice).toBe(17000);
    expect(json.data.anamiShare).toBe(17000);
    expect(json.data.hotelShare).toBe(0);
    expect(json.data.client.fullName).toBe("Juan Alfaro");

    const bookingCall = calls.find((c) => c.path === "/bookings/v1/bookings");
    expect(bookingCall?.headers["idempotency-key"]).toBe("idem-key-001");
    expect(bookingCall?.headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
    expect(bookingCall?.headers["x-api-key"]).toBeUndefined();
  });

  it("POST /v1/appointments auto-detects HOTEL when serviceId is in IKEDA_HOTEL_SERVICE_IDS", async () => {
    const mockHotelService = {
      ...mockCatalogItem,
      id: TEST_IDS.serviceHotel40Id,
      name: "Masaje Hotel 40 min",
      base_price: 20000,
      duration_minutes: 40,
    };

    installFetchMock((call) => {
      if (call.method === "GET" && call.path === `/crm/v1/clients/${TEST_IDS.clientId}`) {
        return ikedaOk(mockClient);
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockHotelService]);
      }
      if (call.method === "POST" && call.path === "/events/v1/events") {
        return ikedaOk(
          {
            id: TEST_IDS.eventId,
            tenant_id: TEST_IDS.tenantId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita - Juan Alfaro",
            description: null,
            time_range: {
              starts_at: "2026-12-10T14:00:00.000Z",
              ends_at: "2026-12-10T14:40:00.000Z",
            },
            timezone: "America/Santiago",
            rrule: null,
            status: "CONFIRMED",
            external_resource_id: null,
            metadata: {},
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      if (call.method === "POST" && call.path === "/bookings/v1/bookings") {
        const body = call.body as Record<string, unknown>;
        return ikedaOk(
          {
            id: TEST_IDS.bookingId,
            tenant_id: TEST_IDS.tenantId,
            booking_code: "BK-20261210-htl001",
            client_id: TEST_IDS.clientId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            event_id: TEST_IDS.eventId,
            starts_at: body.starts_at,
            ends_at: body.ends_at,
            timezone: "America/Santiago",
            status: "SCHEDULED",
            subtotal: 20000,
            tax_total: 0,
            total_price: 20000,
            total_duration_minutes: 40,
            currency: "CLP",
            notes: null,
            cancellation_reason: null,
            cancelled_at: null,
            completed_at: null,
            metadata: body.metadata,
            created_by: TEST_IDS.userId,
            updated_by: null,
            items: [
              {
                id: "99999999-9999-4999-8999-999999999998",
                catalog_item_id: TEST_IDS.serviceHotel40Id,
                variant_id: null,
                sku_snapshot: null,
                name_snapshot: "Masaje Hotel 40 min",
                quantity: 1,
                unit_price_snapshot: 20000,
                duration_minutes_snapshot: 40,
                buffer_minutes_snapshot: 0,
                metadata: {},
              },
            ],
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        clientId: TEST_IDS.clientId,
        serviceIds: [TEST_IDS.serviceHotel40Id],
        startsAt: "2026-12-10T14:00:00.000Z",
      }),
    });

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.data.locationType).toBe("HOTEL");
    expect(json.data.totalPrice).toBe(20000);
    expect(json.data.hotelShare).toBe(8000);
    expect(json.data.anamiShare).toBe(12000);
  });

  it("translates 409 Conflict from events-api to clear message and skips bookings-api", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "GET" && call.path.startsWith("/crm/v1/clients/")) {
        return ikedaOk(mockClient);
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockCatalogItem]);
      }
      if (call.method === "POST" && call.path === "/events/v1/events") {
        return ikedaError(409, "Event overlaps existing slot");
      }
      return ikedaError(500, "Should not be called");
    });

    const res = await app.request("/v1/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        clientId: TEST_IDS.clientId,
        serviceIds: [TEST_IDS.serviceDescontracturanteId],
        startsAt: "2026-12-10T14:00:00.000Z",
        locationType: "PARTICULAR",
      }),
    });

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.message).toContain("horario");
    expect(calls.some((c) => c.path.startsWith("/bookings"))).toBe(false);
  });

  it("COMPENSATION: deletes newly created event in events-api when bookings-api fails", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "GET" && call.path.startsWith("/crm/v1/clients/")) {
        return ikedaOk(mockClient);
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockCatalogItem]);
      }
      if (call.method === "POST" && call.path === "/events/v1/events") {
        return ikedaOk(
          {
            id: TEST_IDS.eventId,
            tenant_id: TEST_IDS.tenantId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita - Juan Alfaro",
            description: null,
            time_range: {
              starts_at: "2026-12-10T14:00:00.000Z",
              ends_at: "2026-12-10T14:40:00.000Z",
            },
            timezone: "America/Santiago",
            rrule: null,
            status: "CONFIRMED",
            external_resource_id: null,
            metadata: {},
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      if (call.method === "POST" && call.path === "/bookings/v1/bookings") {
        return ikedaError(500, "Database failure in bookings-api");
      }
      if (
        call.method === "DELETE" &&
        call.path === `/events/v1/events/${TEST_IDS.eventId}`
      ) {
        return ikedaOk({ deleted: true });
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({
        clientId: TEST_IDS.clientId,
        serviceIds: [TEST_IDS.serviceDescontracturanteId],
        startsAt: "2026-12-10T14:00:00.000Z",
        locationType: "PARTICULAR",
      }),
    });

    expect(res.status).toBe(500);
    const deleteCall = calls.find(
      (c) =>
        c.method === "DELETE" &&
        c.path === `/events/v1/events/${TEST_IDS.eventId}`
    );
    expect(deleteCall).toBeDefined();
    expect(deleteCall?.headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
  });

  it("POST /v1/public/appointments reuses existing CRM client and uses X-Api-Key", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/crm/v1/clients/search") {
        return ikedaPaginated([mockClient], {
          page: 1,
          limit: 1,
          total_items: 1,
          total_pages: 1,
          has_next_page: false,
          has_prev_page: false,
        });
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockCatalogItem]);
      }
      if (call.method === "POST" && call.path === "/events/v1/events") {
        return ikedaOk(
          {
            id: TEST_IDS.eventId,
            tenant_id: TEST_IDS.tenantId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita - Juan Alfaro",
            description: null,
            time_range: {
              starts_at: "2026-12-10T16:00:00.000Z",
              ends_at: "2026-12-10T16:40:00.000Z",
            },
            timezone: "America/Santiago",
            rrule: null,
            status: "CONFIRMED",
            external_resource_id: null,
            metadata: {},
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      if (call.method === "POST" && call.path === "/bookings/v1/bookings") {
        const body = call.body as Record<string, unknown>;
        return ikedaOk(
          {
            id: TEST_IDS.bookingId,
            tenant_id: TEST_IDS.tenantId,
            booking_code: "BK-20261210-pub001",
            client_id: TEST_IDS.clientId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            event_id: TEST_IDS.eventId,
            starts_at: body.starts_at,
            ends_at: body.ends_at,
            timezone: "America/Santiago",
            status: "SCHEDULED",
            subtotal: 17000,
            tax_total: 0,
            total_price: 17000,
            total_duration_minutes: 40,
            currency: "CLP",
            notes: null,
            cancellation_reason: null,
            cancelled_at: null,
            completed_at: null,
            metadata: body.metadata,
            created_by: null,
            updated_by: null,
            items: [
              {
                id: "99999999-9999-4999-8999-999999999999",
                catalog_item_id: TEST_IDS.serviceDescontracturanteId,
                variant_id: null,
                sku_snapshot: null,
                name_snapshot: "Masaje Descontracturante",
                quantity: 1,
                unit_price_snapshot: 17000,
                duration_minutes_snapshot: 40,
                buffer_minutes_snapshot: 0,
                metadata: {},
              },
            ],
            created_at: "2026-12-04T12:00:00Z",
            updated_at: "2026-12-04T12:00:00Z",
            deleted_at: null,
          },
          201
        );
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/public/appointments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "20.0.0.1",
      },
      body: JSON.stringify({
        client: {
          fullName: "Juan Alfaro",
          rut: "19158143-1",
          email: "juan@example.com",
        },
        serviceIds: [TEST_IDS.serviceDescontracturanteId],
        startsAt: "2026-12-10T16:00:00.000Z",
      }),
    });

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.totalPrice).toBe(17000);
    expect(json.data).not.toHaveProperty("anamiShare");
    expect(json.data).not.toHaveProperty("hotelShare");
    // Did NOT create a duplicate client
    expect(
      calls.some((c) => c.method === "POST" && c.path === "/crm/v1/clients")
    ).toBe(false);
    // All calls used X-Api-Key only
    for (const c of calls) {
      expect(c.headers["x-api-key"]).toBe(TEST_ENV.IKEDA_PUBLIC_API_KEY);
      expect(c.headers["authorization"]).toBeUndefined();
    }
  });

  it("DELETE /v1/appointments/:id cancels booking and deletes linked event", async () => {
    const { calls } = installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      ) {
        return ikedaOk({
          id: TEST_IDS.bookingId,
          event_id: TEST_IDS.eventId,
          client_id: TEST_IDS.clientId,
          status: "SCHEDULED",
        });
      }
      if (
        call.method === "PATCH" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}/status`
      ) {
        return ikedaOk({ id: TEST_IDS.bookingId, status: "CANCELLED" });
      }
      if (
        call.method === "DELETE" &&
        call.path === `/events/v1/events/${TEST_IDS.eventId}`
      ) {
        return ikedaOk({ deleted: true });
      }
      return ikedaError(404, "Not found");
    });

    const res = await app.request(`/v1/appointments/${TEST_IDS.bookingId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });

    expect(res.status).toBe(200);
    expect(
      calls.some(
        (c) =>
          c.method === "PATCH" &&
          c.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}/status`
      )
    ).toBe(true);
    expect(
      calls.some(
        (c) =>
          c.method === "DELETE" &&
          c.path === `/events/v1/events/${TEST_IDS.eventId}`
      )
    ).toBe(true);
  });

  it("GET /v1/appointments/availability resolves excludeId (booking.id) -> event_id", async () => {
    const targetDate = "2026-12-20";
    const blockedStart = new Date(`${targetDate}T10:00:00`).toISOString();
    const blockedEnd = new Date(`${targetDate}T10:40:00`).toISOString();

    installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      ) {
        return ikedaOk({
          id: TEST_IDS.bookingId,
          event_id: TEST_IDS.eventId,
          status: "SCHEDULED",
        });
      }
      if (call.method === "GET" && call.path.startsWith("/events/v1/events?")) {
        return ikedaOk([
          {
            event_id: TEST_IDS.eventId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita propia a reprogramar",
            time_range: { starts_at: blockedStart, ends_at: blockedEnd },
            status: "CONFIRMED",
            is_recurring: false,
            is_exception: false,
          },
        ]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request(
      `/v1/appointments/availability?date=${targetDate}&durationMinutes=40&excludeId=${TEST_IDS.bookingId}`,
      {
        headers: { Authorization: `Bearer ${FAKE_JWT}` },
      }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.availableSlots).toContain("10:00");
  });

  it("PATCH /v1/appointments/:id with status-only skips catalog-api and detail updates", async () => {
    const existingBooking = {
      id: TEST_IDS.bookingId,
      tenant_id: TEST_IDS.tenantId,
      booking_code: "BK-20261210-old001",
      client_id: TEST_IDS.clientId,
      calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
      event_id: TEST_IDS.eventId,
      starts_at: "2026-12-10T14:00:00.000Z",
      ends_at: "2026-12-10T14:40:00.000Z",
      timezone: "America/Santiago",
      status: "SCHEDULED",
      subtotal: 17000,
      tax_total: 0,
      total_price: 17000,
      total_duration_minutes: 40,
      currency: "CLP",
      notes: null,
      cancellation_reason: null,
      cancelled_at: null,
      completed_at: null,
      metadata: {
        location_type: "PARTICULAR",
        anami_share: 17000,
        hotel_share: 0,
      },
      created_by: TEST_IDS.userId,
      updated_by: null,
      items: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          catalog_item_id: TEST_IDS.serviceDescontracturanteId,
          variant_id: null,
          sku_snapshot: null,
          name_snapshot: "Masaje Descontracturante",
          quantity: 1,
          unit_price_snapshot: 17000,
          duration_minutes_snapshot: 40,
          buffer_minutes_snapshot: 0,
          metadata: {},
        },
      ],
      created_at: "2026-12-04T12:00:00Z",
      updated_at: "2026-12-04T12:00:00Z",
      deleted_at: null,
    };

    const { calls } = installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      ) {
        return ikedaOk(existingBooking);
      }
      if (
        call.method === "PATCH" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}/status`
      ) {
        return ikedaOk({ ...existingBooking, status: "COMPLETED" });
      }
      if (
        call.method === "GET" &&
        call.path === `/crm/v1/clients/${TEST_IDS.clientId}`
      ) {
        return ikedaOk(mockClient);
      }
      return ikedaError(500, `Unexpected call ${call.method} ${call.path}`);
    });

    const res = await app.request(`/v1/appointments/${TEST_IDS.bookingId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({ status: "COMPLETED" }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.status).toBe("COMPLETED");
    expect(calls.some((c) => c.path.startsWith("/catalog"))).toBe(false);
    expect(calls.some((c) => c.path.startsWith("/events"))).toBe(false);
    expect(
      calls.some(
        (c) =>
          c.method === "PATCH" &&
          c.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      )
    ).toBe(false);
  });

  it("COMPENSATION: PATCH /v1/appointments/:id reverts event time in events-api when updateBooking fails", async () => {
    const originalStart = "2026-12-10T14:00:00.000Z";
    const originalEnd = "2026-12-10T14:40:00.000Z";
    const newStart = "2026-12-10T16:00:00.000Z";

    const existingBooking = {
      id: TEST_IDS.bookingId,
      tenant_id: TEST_IDS.tenantId,
      booking_code: "BK-20261210-resch01",
      client_id: TEST_IDS.clientId,
      calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
      event_id: TEST_IDS.eventId,
      starts_at: originalStart,
      ends_at: originalEnd,
      timezone: "America/Santiago",
      status: "SCHEDULED",
      subtotal: 17000,
      tax_total: 0,
      total_price: 17000,
      total_duration_minutes: 40,
      currency: "CLP",
      notes: null,
      cancellation_reason: null,
      cancelled_at: null,
      completed_at: null,
      metadata: {
        location_type: "PARTICULAR",
        anami_share: 17000,
        hotel_share: 0,
      },
      created_by: TEST_IDS.userId,
      updated_by: null,
      items: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          catalog_item_id: TEST_IDS.serviceDescontracturanteId,
          variant_id: null,
          sku_snapshot: null,
          name_snapshot: "Masaje Descontracturante",
          quantity: 1,
          unit_price_snapshot: 17000,
          duration_minutes_snapshot: 40,
          buffer_minutes_snapshot: 0,
          metadata: {},
        },
      ],
      created_at: "2026-12-04T12:00:00Z",
      updated_at: "2026-12-04T12:00:00Z",
      deleted_at: null,
    };

    const { calls } = installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      ) {
        return ikedaOk(existingBooking);
      }
      if (call.method === "POST" && call.path === "/catalog/v1/items/batch") {
        return ikedaOk([mockCatalogItem]);
      }
      if (
        call.method === "PATCH" &&
        call.path === `/events/v1/events/${TEST_IDS.eventId}`
      ) {
        return ikedaOk({ id: TEST_IDS.eventId });
      }
      if (
        call.method === "PATCH" &&
        call.path === `/bookings/v1/bookings/${TEST_IDS.bookingId}`
      ) {
        return ikedaError(409, "Booking is in a terminal state");
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request(`/v1/appointments/${TEST_IDS.bookingId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FAKE_JWT}`,
      },
      body: JSON.stringify({ startsAt: newStart }),
    });

    expect(res.status).toBe(409);

    const eventPatchCalls = calls.filter(
      (c) =>
        c.method === "PATCH" &&
        c.path === `/events/v1/events/${TEST_IDS.eventId}`
    );
    expect(eventPatchCalls).toHaveLength(2);
    expect(eventPatchCalls[0].body).toEqual({
      starts_at: newStart,
      ends_at: "2026-12-10T16:40:00.000Z",
    });
    expect(eventPatchCalls[1].body).toEqual({
      starts_at: originalStart,
      ends_at: originalEnd,
    });
  });

  it("GET /v1/appointments with 0 bookings short-circuits client hydration and sends valid FilterGroup Criteria", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/bookings/v1/bookings/search") {
        return ikedaPaginated([], {
          page: 1,
          limit: 10,
          total_items: 0,
          total_pages: 0,
          has_next_page: false,
          has_prev_page: false,
        });
      }
      return ikedaError(500, `Unexpected call ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/appointments", {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual([]);
    expect(json.meta.total).toBe(0);

    // Must NOT call /crm/v1/clients/search when there are 0 bookings
    expect(
      calls.some((c) => c.path === "/crm/v1/clients/search")
    ).toBe(false);

    // Root filter must always be a FilterGroup ({ and: [...] }), never a bare condition
    const bookingsCall = calls.find(
      (c) => c.method === "POST" && c.path === "/bookings/v1/bookings/search"
    );
    expect(bookingsCall?.body).toEqual({
      filter: {
        and: [{ field: "status", operator: "neq", value: "CANCELLED" }],
      },
      orderBy: [{ field: "starts_at", direction: "desc" }],
      pagination: { page: 1, limit: 10 },
    });
  });

  it("GET /v1/appointments hydrates unique clients with valid FilterGroup Criteria (and + operator 'in')", async () => {
    const secondClientId = "aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const secondBookingId = "ccccccc2-cccc-4ccc-8ccc-cccccccccccc";
    const thirdBookingId = "ccccccc3-cccc-4ccc-8ccc-cccccccccccc";

    const makeBooking = (id: string, clientId: string, startsAt: string) => ({
      id,
      tenant_id: TEST_IDS.tenantId,
      booking_code: `BK-${id.slice(0, 8)}`,
      client_id: clientId,
      calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
      event_id: TEST_IDS.eventId,
      starts_at: startsAt,
      ends_at: "2026-12-10T14:40:00.000Z",
      timezone: "America/Santiago",
      status: "SCHEDULED",
      subtotal: 17000,
      tax_total: 0,
      total_price: 17000,
      total_duration_minutes: 40,
      currency: "CLP",
      notes: null,
      cancellation_reason: null,
      cancelled_at: null,
      completed_at: null,
      metadata: {
        location_type: "PARTICULAR",
        anami_share: 17000,
        hotel_share: 0,
      },
      created_by: TEST_IDS.userId,
      updated_by: null,
      items: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          catalog_item_id: TEST_IDS.serviceDescontracturanteId,
          variant_id: null,
          sku_snapshot: null,
          name_snapshot: "Masaje Descontracturante",
          quantity: 1,
          unit_price_snapshot: 17000,
          duration_minutes_snapshot: 40,
          buffer_minutes_snapshot: 0,
          metadata: {},
        },
      ],
      created_at: "2026-12-04T12:00:00Z",
      updated_at: "2026-12-04T12:00:00Z",
      deleted_at: null,
    });

    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/bookings/v1/bookings/search") {
        return ikedaPaginated(
          [
            makeBooking(TEST_IDS.bookingId, TEST_IDS.clientId, "2026-12-10T14:00:00.000Z"),
            makeBooking(secondBookingId, secondClientId, "2026-12-10T15:00:00.000Z"),
            makeBooking(thirdBookingId, TEST_IDS.clientId, "2026-12-10T16:00:00.000Z"),
          ],
          {
            page: 1,
            limit: 10,
            total_items: 3,
            total_pages: 1,
            has_next_page: false,
            has_prev_page: false,
          }
        );
      }
      if (call.method === "POST" && call.path === "/crm/v1/clients/search") {
        return ikedaPaginated(
          [
            mockClient,
            { ...mockClient, id: secondClientId, full_name: "María López" },
          ],
          {
            page: 1,
            limit: 2,
            total_items: 2,
            total_pages: 1,
            has_next_page: false,
            has_prev_page: false,
          }
        );
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request("/v1/appointments?page=1&limit=10", {
      headers: { Authorization: `Bearer ${FAKE_JWT}` },
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(3);
    expect(json.data[0].client).toEqual({
      id: TEST_IDS.clientId,
      fullName: "Juan Alfaro",
    });
    expect(json.data[1].client).toEqual({
      id: secondClientId,
      fullName: "María López",
    });
    expect(json.data[2].client).toEqual({
      id: TEST_IDS.clientId,
      fullName: "Juan Alfaro",
    });

    const clientsSearchCalls = calls.filter(
      (c) => c.method === "POST" && c.path === "/crm/v1/clients/search"
    );
    expect(clientsSearchCalls).toHaveLength(1);
    expect(clientsSearchCalls[0].body).toEqual({
      filter: {
        and: [
          {
            field: "id",
            operator: "in",
            value: [TEST_IDS.clientId, secondClientId],
          },
        ],
      },
      pagination: { page: 1, limit: 2 },
    });
    expect(clientsSearchCalls[0].headers["authorization"]).toBe(
      `Bearer ${FAKE_JWT}`
    );
    expect(clientsSearchCalls[0].headers["x-api-key"]).toBeUndefined();
  });

  it("GET /v1/appointments/availability filters past slots by default (includePast=false) and when includePast=true without Bearer", async () => {
    const pastDate = "2020-05-10";

    installFetchMock((call) => {
      if (call.method === "GET" && call.path.startsWith("/events/v1/events?")) {
        return ikedaOk([]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    // Default (includePast omitted / false) with Bearer still filters past slots
    const defaultRes = await app.request(
      `/v1/appointments/availability?date=${pastDate}&durationMinutes=40`,
      {
        headers: { Authorization: `Bearer ${FAKE_JWT}` },
      }
    );
    expect(defaultRes.status).toBe(200);
    const defaultJson = await defaultRes.json();
    expect(defaultJson.data.availableSlots).toEqual([]);

    // Explicit includePast=false
    const explicitFalseRes = await app.request(
      `/v1/appointments/availability?date=${pastDate}&durationMinutes=40&includePast=false`,
      {
        headers: { Authorization: `Bearer ${FAKE_JWT}` },
      }
    );
    expect(explicitFalseRes.status).toBe(200);
    const explicitFalseJson = await explicitFalseRes.json();
    expect(explicitFalseJson.data.availableSlots).toEqual([]);

    // Public channel: includePast=true WITHOUT Bearer must still filter past slots
    const publicRes = await app.request(
      `/v1/appointments/availability?date=${pastDate}&durationMinutes=40&includePast=true`
    );
    expect(publicRes.status).toBe(200);
    const publicJson = await publicRes.json();
    expect(publicJson.data.availableSlots).toEqual([]);
  });

  it("GET /v1/appointments/availability with includePast=true and Bearer returns past slots while excluding blocking events", async () => {
    const pastDate = "2020-05-10";
    const lunchStart = new Date(`${pastDate}T13:00:00`).toISOString();
    const lunchEnd = new Date(`${pastDate}T14:00:00`).toISOString();

    const { calls } = installFetchMock((call) => {
      if (call.method === "GET" && call.path.startsWith("/events/v1/events?")) {
        return ikedaOk([
          {
            event_id: TEST_IDS.eventId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Colación",
            time_range: { starts_at: lunchStart, ends_at: lunchEnd },
            status: "CONFIRMED",
            is_recurring: false,
            is_exception: false,
          },
        ]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request(
      `/v1/appointments/availability?date=${pastDate}&durationMinutes=40&includePast=true`,
      {
        headers: { Authorization: `Bearer ${FAKE_JWT}` },
      }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.date).toBe(pastDate);
    expect(json.data.availableSlots).toContain("08:00");
    expect(json.data.availableSlots).toContain("12:20");
    expect(json.data.availableSlots).toContain("14:00");
    // Overlaps blocking event "Colación" (13:00-14:00)
    expect(json.data.availableSlots).not.toContain("12:30");
    expect(json.data.availableSlots).not.toContain("13:00");
    expect(json.data.availableSlots).not.toContain("13:50");
    // Forwarded Bearer only
    expect(calls[0].headers["authorization"]).toBe(`Bearer ${FAKE_JWT}`);
    expect(calls[0].headers["x-api-key"]).toBeUndefined();
  });
});
