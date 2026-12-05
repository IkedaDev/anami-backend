import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CALENDAR_CACHE_TTL_MS,
  normalizeWorkingHours,
  resetCalendarCache,
} from "../src/modules/appointments/public-schedule";
import app from "../src/server";
import {
  applyTestEnv,
  ikedaError,
  ikedaOk,
  installFetchMock,
  TEST_ENV,
  TEST_IDS,
} from "./helpers/mock-ikeda";

const mockCalendar = {
  id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
  tenant_id: TEST_IDS.tenantId,
  name: "Agenda Anami",
  timezone: "America/Santiago",
  allow_overlaps: false,
  working_hours: {
    monday: [
      { start: "09:00", end: "13:00" },
      { start: "14:30", end: "19:30" },
    ],
    wed: { start: "10:00", end: "18:00" },
    sun: null,
  },
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  deleted_at: null,
};

describe("GET /v1/appointments/public-schedule", () => {
  beforeEach(() => {
    applyTestEnv();
    resetCalendarCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetCalendarCache();
  });

  it("returns normalized workingHours and PII-free busyBlocks in calendar timezone (including midnight split)", async () => {
    const { calls } = installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/events/v1/calendars/${TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID}`
      ) {
        return ikedaOk(mockCalendar);
      }
      if (call.method === "GET" && call.path.startsWith("/events/v1/events?")) {
        return ikedaOk([
          {
            event_id: TEST_IDS.eventId,
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita - Paciente Secreto Juan Perez",
            // 2026-12-07 10:00 to 11:00 in America/Santiago (UTC-3 in December)
            time_range: {
              starts_at: "2026-12-07T13:00:00.000Z",
              ends_at: "2026-12-07T14:00:00.000Z",
            },
            status: "CONFIRMED",
            is_recurring: false,
            is_exception: false,
          },
          {
            event_id: "77777777-7777-4777-8777-777777777702",
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Bloqueo manual médico privado",
            // Crosses midnight in America/Santiago (UTC-3): 2026-12-07 22:30 -> 2026-12-08 01:00
            time_range: {
              starts_at: "2026-12-08T01:30:00.000Z",
              ends_at: "2026-12-08T04:00:00.000Z",
            },
            status: "TENTATIVE",
            is_recurring: false,
            is_exception: false,
          },
          {
            event_id: "77777777-7777-4777-8777-777777777703",
            calendar_id: TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID,
            title: "Cita Cancelada Maria",
            time_range: {
              starts_at: "2026-12-07T16:00:00.000Z",
              ends_at: "2026-12-07T17:00:00.000Z",
            },
            status: "CANCELLED",
            is_recurring: false,
            is_exception: false,
          },
        ]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    const res = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-07&to=2026-12-13",
      {
        headers: { "X-Forwarded-For": "30.0.0.1" },
      }
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual({
      timezone: "America/Santiago",
      slotIntervalMinutes: 30,
      workingHours: {
        "0": [],
        "1": [
          { start: "09:00", end: "13:00" },
          { start: "14:30", end: "19:30" },
        ],
        "2": [],
        "3": [{ start: "10:00", end: "18:00" }],
        "4": [],
        "5": [],
        "6": [],
      },
      busyBlocks: [
        { date: "2026-12-07", start: "10:00", end: "11:00" },
        { date: "2026-12-07", start: "22:30", end: "24:00" },
        { date: "2026-12-08", start: "00:00", end: "01:00" },
      ],
    });

    // Strict Zero-PII check
    const rawPayload = JSON.stringify(json);
    expect(rawPayload).not.toContain("Paciente");
    expect(rawPayload).not.toContain("Juan Perez");
    expect(rawPayload).not.toContain("Bloqueo manual");
    expect(rawPayload).not.toContain("title");
    expect(rawPayload).not.toContain("event_id");
    for (const block of json.data.busyBlocks) {
      expect(Object.keys(block).sort()).toEqual(["date", "end", "start"]);
    }

    // Strict credential separation: X-Api-Key only, never Authorization
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.headers["x-api-key"]).toBe(TEST_ENV.IKEDA_PUBLIC_API_KEY);
      expect(call.headers["authorization"]).toBeUndefined();
    }
  });

  it("returns 422 when date range exceeds 14 days, from > to, or format is invalid", async () => {
    const { calls } = installFetchMock(() =>
      ikedaError(500, "Should not call Ikeda on validation failure")
    );

    const overRange = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-01&to=2026-12-16",
      { headers: { "X-Forwarded-For": "30.0.0.2" } }
    );
    expect(overRange.status).toBe(422);

    const invertedRange = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-10&to=2026-12-07",
      { headers: { "X-Forwarded-For": "30.0.0.3" } }
    );
    expect(invertedRange.status).toBe(422);

    const badFormat = await app.request(
      "/v1/appointments/public-schedule?from=07-12-2026&to=2026-12-13",
      { headers: { "X-Forwarded-For": "30.0.0.4" } }
    );
    expect(badFormat.status).toBe(422);

    expect(calls).toHaveLength(0);
  });

  it("caches calendar metadata for 5 minutes and refreshes after TTL expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T12:00:00.000Z"));

    const { calls } = installFetchMock((call) => {
      if (
        call.method === "GET" &&
        call.path === `/events/v1/calendars/${TEST_ENV.IKEDA_DEFAULT_CALENDAR_ID}`
      ) {
        return ikedaOk(mockCalendar);
      }
      if (call.method === "GET" && call.path.startsWith("/events/v1/events?")) {
        return ikedaOk([]);
      }
      return ikedaError(404, `Unhandled ${call.method} ${call.path}`);
    });

    // 1st call -> fetches calendar + events
    const first = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-07&to=2026-12-13",
      { headers: { "X-Forwarded-For": "30.0.0.5" } }
    );
    expect(first.status).toBe(200);

    // 2nd call within 5 minutes -> hits calendar cache, fetches only events
    vi.advanceTimersByTime(CALENDAR_CACHE_TTL_MS - 10_000);
    const second = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-07&to=2026-12-13",
      { headers: { "X-Forwarded-For": "30.0.0.6" } }
    );
    expect(second.status).toBe(200);

    const calendarCallsBeforeExpiry = calls.filter((c) =>
      c.path.startsWith("/events/v1/calendars/")
    );
    expect(calendarCallsBeforeExpiry).toHaveLength(1);

    // 3rd call after TTL expires -> refreshes calendar
    vi.advanceTimersByTime(15_000);
    const third = await app.request(
      "/v1/appointments/public-schedule?from=2026-12-07&to=2026-12-13",
      { headers: { "X-Forwarded-For": "30.0.0.7" } }
    );
    expect(third.status).toBe(200);

    const calendarCallsAfterExpiry = calls.filter((c) =>
      c.path.startsWith("/events/v1/calendars/")
    );
    expect(calendarCallsAfterExpiry).toHaveLength(2);
  });

  it("normalizes workingHours across short names, full names, numeric keys and single objects", () => {
    const normalized = normalizeWorkingHours({
      sun: { start: "10:00", end: "14:00" },
      mon: [
        { start: "15:00", end: "19:00" },
        { start: "9:00", end: "13:00" },
      ],
      tuesday: { start: "09:30", end: "12:30" },
      "5": [{ start: "08:30", end: "17:00" }],
      saturday: null,
    });

    expect(normalized).toEqual({
      "0": [{ start: "10:00", end: "14:00" }],
      "1": [
        { start: "09:00", end: "13:00" },
        { start: "15:00", end: "19:00" },
      ],
      "2": [{ start: "09:30", end: "12:30" }],
      "3": [],
      "4": [],
      "5": [{ start: "08:30", end: "17:00" }],
      "6": [],
    });
  });
});
