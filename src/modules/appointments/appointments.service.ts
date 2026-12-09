import { HTTPException } from "hono/http-exception";
import { getEnv } from "../../config/env";
import type { PaginatedResult } from "../../core/pagination";
import {
  ikedaClient,
  IkedaHttpClient,
  type IkedaRequestContext,
} from "../../infrastructure/ikeda/ikeda.client";
import { IkedaApiError } from "../../infrastructure/ikeda/ikeda.errors";
import type {
  IkedaCatalogItem,
  IkedaClient,
  IkedaFilterNode,
} from "../../infrastructure/ikeda/ikeda.types";
import {
  mapBookingToAppointment,
  toPublicAppointment,
} from "./appointments.mapper";
import type {
  AppointmentResponseDTO,
  CreateAppointmentInput,
  CreatePublicAppointmentInput,
  PublicAppointmentResponseDTO,
  PublicScheduleResponseDTO,
  UpdateAppointmentInput,
} from "./appointments.schema";
import { calculateAppointmentPricing, extractAnamiMetadata } from "./pricing";
import {
  buildBusyBlocks,
  DEFAULT_CALENDAR_TIMEZONE,
  getCachedCalendar,
  normalizeWorkingHours,
  PUBLIC_SCHEDULE_SLOT_INTERVAL_MINUTES,
  setCachedCalendar,
} from "./public-schedule";

const ANAMI_TIMEZONE = "America/Santiago";
const AVAILABILITY_START_HOUR = 8;
const AVAILABILITY_END_HOUR = 23;
const AVAILABILITY_STEP_MINUTES = 10;

function zonedLocalDateTimeToUtcMs(
  dateStr: string,
  timeStr: string,
  timeZone: string
): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(new Date(guessUtcMs));
  const pYear = Number(parts.find((p) => p.type === "year")?.value);
  const pMonth = Number(parts.find((p) => p.type === "month")?.value);
  const pDay = Number(parts.find((p) => p.type === "day")?.value);
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value);
  const pHour = rawHour === 24 ? 0 : rawHour;
  const pMinute = Number(parts.find((p) => p.type === "minute")?.value);
  const pSecond = Number(parts.find((p) => p.type === "second")?.value);

  const representedAsUtcMs = Date.UTC(
    pYear,
    pMonth - 1,
    pDay,
    pHour,
    pMinute,
    pSecond
  );
  const offsetMs = representedAsUtcMs - guessUtcMs;
  return guessUtcMs - offsetMs;
}

export class AppointmentsService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  private async fetchAndValidateCatalogItems(
    serviceIds: string[],
    ctx: IkedaRequestContext
  ): Promise<IkedaCatalogItem[]> {
    const uniqueIds = Array.from(new Set(serviceIds));
    const res = await this.client.getCatalogItemsBatch(uniqueIds, ctx);
    const activeById = new Map<string, IkedaCatalogItem>();
    for (const item of res.data) {
      if (item.is_active) {
        activeById.set(item.id, item);
      }
    }

    const ordered: IkedaCatalogItem[] = [];
    for (const id of serviceIds) {
      const found = activeById.get(id);
      if (!found) {
        throw new HTTPException(400, { message: "Servicios inválidos o inactivos." });
      }
      ordered.push(found);
    }

    return ordered;
  }

  private async findOrCreatePublicClient(
    input: CreatePublicAppointmentInput["client"],
    ctx: IkedaRequestContext
  ): Promise<IkedaClient> {
    const orConditions: IkedaFilterNode[] = [];
    if (input.rut) {
      orConditions.push({ field: "tax_id", operator: "eq", value: input.rut });
    }
    if (input.email) {
      orConditions.push({ field: "email", operator: "eq", value: input.email });
    }

    if (orConditions.length > 0) {
      const searchRes = await this.client.searchClients(
        {
          filter: { or: orConditions },
          pagination: { page: 1, limit: 1 },
        },
        ctx
      );

      if (searchRes.data.length > 0) {
        return searchRes.data[0];
      }
    }

    const created = await this.client.createClient(
      {
        full_name: input.fullName,
        email: input.email,
        phone: input.phone,
        tax_id: input.rut,
        address: input.address,
        notes: input.notes,
        tags: ["web-booking"],
      },
      ctx
    );

    return created.data;
  }

  private async orchestrateCreation(params: {
    clientId: string;
    clientFullName: string;
    startsAtIso: string;
    requestedLocationType?: CreateAppointmentInput["locationType"];
    serviceIds: string[];
    notes?: string;
    ctx: IkedaRequestContext;
    idempotencyKey?: string;
  }): Promise<AppointmentResponseDTO> {
    const env = getEnv();
    const { ctx } = params;

    if (params.serviceIds.length === 0) {
      throw new HTTPException(400, {
        message: "Debe seleccionar al menos un servicio.",
      });
    }

    const catalogItems = await this.fetchAndValidateCatalogItems(
      params.serviceIds,
      ctx
    );

    const pricing = calculateAppointmentPricing({
      catalogItems,
      hotelServiceIds: new Set(env.IKEDA_HOTEL_SERVICE_IDS),
      requestedLocationType: params.requestedLocationType,
    });

    const startDate = new Date(params.startsAtIso);
    const endDate = new Date(
      startDate.getTime() + pricing.durationMinutes * 60_000
    );
    const startsAt = startDate.toISOString();
    const endsAt = endDate.toISOString();

    const effectiveIdempotencyKey =
      params.idempotencyKey ?? crypto.randomUUID();

    // 1. Reserve time slot in events-api
    let createdEventId: string;
    try {
      const eventRes = await this.client.createEvent(
        {
          calendar_id: env.IKEDA_DEFAULT_CALENDAR_ID,
          title: `Cita - ${params.clientFullName}`,
          description: params.notes,
          starts_at: startsAt,
          ends_at: endsAt,
          timezone: ANAMI_TIMEZONE,
          status: "CONFIRMED",
          metadata: {
            client_id: params.clientId,
            location_type: pricing.locationType,
          },
        },
        { ...ctx, idempotencyKey: `evt-${effectiveIdempotencyKey}` }
      );
      createdEventId = eventRes.data.id;
    } catch (error: unknown) {
      if (error instanceof IkedaApiError && error.status === 409) {
        throw new HTTPException(409, {
          message: "El horario seleccionado ya está ocupado.",
        });
      }
      throw error;
    }

    // 2. Create booking in bookings-api with mandatory compensation on failure
    try {
      const bookingRes = await this.client.createBooking(
        {
          client_id: params.clientId,
          calendar_id: env.IKEDA_DEFAULT_CALENDAR_ID,
          event_id: createdEventId,
          starts_at: startsAt,
          ends_at: endsAt,
          timezone: ANAMI_TIMEZONE,
          status: "SCHEDULED",
          currency: "CLP",
          notes: params.notes,
          items: pricing.bookingItems,
          metadata: pricing.metadata,
        },
        { ...ctx, idempotencyKey: effectiveIdempotencyKey }
      );

      return mapBookingToAppointment(bookingRes.data, params.clientFullName);
    } catch (bookingError: unknown) {
      // Mandatory compensation: release the event block so no ghost slots remain
      try {
        await this.client.deleteEvent(createdEventId, ctx);
      } catch (compError: unknown) {
        const compMsg =
          compError instanceof Error ? compError.message : String(compError);
        console.error(
          `[Compensation Failed] Could not delete event ${createdEventId}: ${compMsg}`
        );
      }
      throw bookingError;
    }
  }

  async createPrivate(
    data: CreateAppointmentInput,
    accessToken: string,
    requestId?: string,
    idempotencyKey?: string
  ): Promise<AppointmentResponseDTO> {
    const ctx: IkedaRequestContext = {
      auth: { type: "bearer", token: accessToken },
      requestId,
    };

    const clientRes = await this.client.getClient(data.clientId, ctx);

    return this.orchestrateCreation({
      clientId: clientRes.data.id,
      clientFullName: clientRes.data.full_name,
      startsAtIso: data.startsAt,
      requestedLocationType: data.locationType,
      serviceIds: data.serviceIds,
      notes: data.notes,
      ctx,
      idempotencyKey,
    });
  }

  async createPublic(
    data: CreatePublicAppointmentInput,
    requestId?: string,
    idempotencyKey?: string
  ): Promise<PublicAppointmentResponseDTO> {
    const ctx: IkedaRequestContext = {
      auth: { type: "apiKey" },
      requestId,
    };

    const client = await this.findOrCreatePublicClient(data.client, ctx);

    const created = await this.orchestrateCreation({
      clientId: client.id,
      clientFullName: client.full_name,
      startsAtIso: data.startsAt,
      serviceIds: data.serviceIds,
      notes: data.notes,
      ctx,
      idempotencyKey,
    });

    return toPublicAppointment(created);
  }

  async findAll(
    accessToken: string,
    page: number,
    limit: number,
    from?: string,
    to?: string,
    requestId?: string
  ): Promise<PaginatedResult<AppointmentResponseDTO>> {
    const ctx: IkedaRequestContext = {
      auth: { type: "bearer", token: accessToken },
      requestId,
    };

    const conditions: IkedaFilterNode[] = [
      { field: "status", operator: "neq", value: "CANCELLED" },
    ];

    if (from) {
      conditions.push({ field: "starts_at", operator: "gte", value: from });
    }
    if (to) {
      conditions.push({ field: "starts_at", operator: "lte", value: to });
    }

    const res = await this.client.searchBookings(
      {
        filter: { and: conditions },
        orderBy: [{ field: "starts_at", direction: "desc" }],
        pagination: { page, limit },
      },
      ctx
    );

    // Batch-hydrate client names without N+1 queries
    const clientNames = await this.hydrateClientNames(
      res.data.map((booking) => booking.client_id),
      ctx
    );

    const mapped = res.data.map((booking) =>
      mapBookingToAppointment(
        booking,
        clientNames.get(booking.client_id) ?? "Cliente"
      )
    );

    return {
      data: mapped,
      meta: {
        total: res.pagination.total_items,
        page: res.pagination.page,
        limit: res.pagination.limit,
        totalPages: res.pagination.total_pages,
        hasNextPage: res.pagination.has_next_page,
        hasPreviousPage: res.pagination.has_prev_page,
      },
    };
  }

  private async hydrateClientNames(
    clientIds: string[],
    ctx: IkedaRequestContext
  ): Promise<Map<string, string>> {
    const clientNames = new Map<string, string>();
    const uniqueClientIds = Array.from(new Set(clientIds.filter(Boolean)));

    if (uniqueClientIds.length === 0) {
      return clientNames;
    }

    const clientsRes = await this.client.searchClients(
      {
        filter: {
          and: [{ field: "id", operator: "in", value: uniqueClientIds }],
        },
        pagination: { page: 1, limit: Math.min(uniqueClientIds.length, 100) },
      },
      ctx
    );

    for (const client of clientsRes.data) {
      clientNames.set(client.id, client.full_name);
    }

    return clientNames;
  }

  async update(
    id: string,
    data: UpdateAppointmentInput,
    accessToken: string,
    requestId?: string
  ): Promise<AppointmentResponseDTO> {
    const env = getEnv();
    const ctx: IkedaRequestContext = {
      auth: { type: "bearer", token: accessToken },
      requestId,
    };

    const currentRes = await this.client.getBooking(id, ctx);
    const current = currentRes.data;

    const hasDetailChanges =
      data.startsAt !== undefined ||
      data.serviceIds !== undefined ||
      data.locationType !== undefined ||
      data.notes !== undefined;

    let latestBooking = current;

    if (hasDetailChanges) {
      const currentMeta = extractAnamiMetadata(
        current.metadata,
        current.total_price
      );

      const requestedLocationType =
        data.locationType ?? currentMeta.location_type;
      const startsAtDate = data.startsAt
        ? new Date(data.startsAt)
        : new Date(current.starts_at);

      const idsToUse =
        data.serviceIds ?? current.items.map((item) => item.catalog_item_id);
      if (idsToUse.length === 0) {
        throw new HTTPException(400, {
          message: "Debe seleccionar al menos un servicio.",
        });
      }

      const catalogItems = await this.fetchAndValidateCatalogItems(
        idsToUse,
        ctx
      );

      const pricing = calculateAppointmentPricing({
        catalogItems,
        hotelServiceIds: new Set(env.IKEDA_HOTEL_SERVICE_IDS),
        requestedLocationType,
      });

      const startsAt = startsAtDate.toISOString();
      const endsAt = new Date(
        startsAtDate.getTime() + pricing.durationMinutes * 60_000
      ).toISOString();

      const timeChanged =
        startsAt !== current.starts_at || endsAt !== current.ends_at;

      let eventUpdated = false;

      // Update calendar event if time changed and appointment is not being cancelled
      if (
        timeChanged &&
        current.event_id &&
        data.status !== "CANCELLED" &&
        current.status !== "CANCELLED"
      ) {
        try {
          await this.client.updateEvent(
            current.event_id,
            { starts_at: startsAt, ends_at: endsAt },
            ctx
          );
          eventUpdated = true;
        } catch (error: unknown) {
          if (error instanceof IkedaApiError && error.status === 409) {
            throw new HTTPException(409, {
              message: "El horario seleccionado ya está ocupado.",
            });
          }
          throw error;
        }
      }

      try {
        const updatedRes = await this.client.updateBooking(
          id,
          {
            starts_at: startsAt,
            ends_at: endsAt,
            timezone: ANAMI_TIMEZONE,
            notes: data.notes ?? current.notes ?? undefined,
            items: pricing.bookingItems,
            metadata: pricing.metadata,
          },
          ctx
        );
        latestBooking = updatedRes.data;
      } catch (bookingError: unknown) {
        if (eventUpdated && current.event_id) {
          try {
            await this.client.updateEvent(
              current.event_id,
              { starts_at: current.starts_at, ends_at: current.ends_at },
              ctx
            );
          } catch (compError: unknown) {
            const compMsg =
              compError instanceof Error
                ? compError.message
                : String(compError);
            console.error(
              `[Compensation Failed] Could not revert event ${current.event_id}: ${compMsg}`
            );
          }
        }
        throw bookingError;
      }
    }

    if (data.status && data.status !== latestBooking.status) {
      const statusRes = await this.client.updateBookingStatus(
        id,
        { status: data.status },
        ctx
      );
      latestBooking = statusRes.data;

      if (data.status === "CANCELLED" && latestBooking.event_id) {
        await this.safeDeleteEvent(latestBooking.event_id, ctx);
      }
    }

    const clientRes = await this.client.getClient(latestBooking.client_id, ctx);
    return mapBookingToAppointment(latestBooking, clientRes.data.full_name);
  }

  async cancel(
    id: string,
    accessToken: string,
    requestId?: string
  ): Promise<void> {
    const ctx: IkedaRequestContext = {
      auth: { type: "bearer", token: accessToken },
      requestId,
    };

    const bookingRes = await this.client.getBooking(id, ctx);
    const booking = bookingRes.data;

    await this.client.updateBookingStatus(id, { status: "CANCELLED" }, ctx);

    if (booking.event_id) {
      await this.safeDeleteEvent(booking.event_id, ctx);
    }
  }

  private async safeDeleteEvent(
    eventId: string,
    ctx: IkedaRequestContext
  ): Promise<void> {
    try {
      await this.client.deleteEvent(eventId, ctx);
    } catch (error: unknown) {
      if (error instanceof IkedaApiError && error.status === 404) {
        return;
      }
      throw error;
    }
  }

  async getAvailability(
    dateStr: string,
    durationMinutes: number,
    excludeId?: string,
    accessToken?: string,
    requestId?: string,
    includePast = false
  ): Promise<{ date: string; availableSlots: string[] }> {
    const env = getEnv();
    const ctx: IkedaRequestContext = {
      auth: accessToken
        ? { type: "bearer", token: accessToken }
        : { type: "apiKey" },
      requestId,
    };

    // Resolve booking.id -> event_id when rescheduling an existing appointment
    let excludedEventId: string | null = null;
    if (excludeId) {
      if (!accessToken) {
        throw new HTTPException(401, {
          message: "Se requiere autenticación para usar excludeId.",
        });
      }
      const bookingRes = await this.client.getBooking(excludeId, ctx);
      excludedEventId = bookingRes.data.event_id;
    }

    const searchStart = new Date(`${dateStr}T00:00:00.000Z`);
    const searchEnd = new Date(`${dateStr}T23:59:59.999Z`);

    // Widen query slightly (+/- 4h) to cover America/Santiago timezone offsets safely
    const queryStart = new Date(searchStart.getTime() - 4 * 3600_000).toISOString();
    const queryEnd = new Date(searchEnd.getTime() + 4 * 3600_000).toISOString();

    const eventsRes = await this.client.listEvents(
      {
        calendar_id: env.IKEDA_DEFAULT_CALENDAR_ID,
        starts_at: queryStart,
        ends_at: queryEnd,
      },
      ctx
    );

    const busyRanges = eventsRes.data
      .filter(
        (ev) =>
          ev.status !== "CANCELLED" &&
          (!excludedEventId || ev.event_id !== excludedEventId)
      )
      .map((ev) => ({
        startMs: new Date(ev.time_range.starts_at).getTime(),
        endMs: new Date(ev.time_range.ends_at).getTime(),
      }));

    const availableSlots: string[] = [];
    const nowMs = Date.now();
    const allowPastSlots = Boolean(excludeId || (includePast && accessToken));
    const limitHourMs = zonedLocalDateTimeToUtcMs(
      dateStr,
      `${AVAILABILITY_END_HOUR.toString().padStart(2, "0")}:00`,
      ANAMI_TIMEZONE
    );

    for (let h = AVAILABILITY_START_HOUR; h < AVAILABILITY_END_HOUR; h++) {
      for (let m = 0; m < 60; m += AVAILABILITY_STEP_MINUTES) {
        const timeStr = `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
        const slotStartMs = zonedLocalDateTimeToUtcMs(
          dateStr,
          timeStr,
          ANAMI_TIMEZONE
        );
        const slotEndMs = slotStartMs + durationMinutes * 60_000;

        if (!allowPastSlots && slotStartMs < nowMs) {
          continue;
        }

        if (slotEndMs > limitHourMs) {
          continue;
        }

        const hasConflict = busyRanges.some(
          (busy) => slotStartMs < busy.endMs && slotEndMs > busy.startMs
        );

        if (!hasConflict) {
          availableSlots.push(timeStr);
        }
      }
    }

    return { date: dateStr, availableSlots };
  }

  async getPublicSchedule(
    fromDate: string,
    toDate: string,
    requestId?: string
  ): Promise<PublicScheduleResponseDTO> {
    const env = getEnv();
    const calendarId = env.IKEDA_DEFAULT_CALENDAR_ID;
    const ctx: IkedaRequestContext = {
      auth: { type: "apiKey" },
      requestId,
    };

    // Fetch calendar with 5-minute in-memory TTL cache
    let calendar = getCachedCalendar(calendarId);
    if (!calendar) {
      const calendarRes = await this.client.getCalendar(calendarId, ctx);
      calendar = calendarRes.data;
      setCachedCalendar(calendarId, calendar);
    }

    const timezone = calendar.timezone?.trim() || DEFAULT_CALENDAR_TIMEZONE;
    const workingHours = normalizeWorkingHours(calendar.working_hours);

    // Widen UTC query window by +/-14h to cover any calendar timezone safely
    const rangeStartMs = Date.parse(`${fromDate}T00:00:00.000Z`);
    const rangeEndMs = Date.parse(`${toDate}T23:59:59.999Z`);
    const queryStart = new Date(rangeStartMs - 14 * 3600_000).toISOString();
    const queryEnd = new Date(rangeEndMs + 14 * 3600_000).toISOString();

    const eventsRes = await this.client.listEvents(
      {
        calendar_id: calendarId,
        starts_at: queryStart,
        ends_at: queryEnd,
      },
      ctx
    );

    const busyBlocks = buildBusyBlocks(
      eventsRes.data,
      timezone,
      fromDate,
      toDate
    );

    return {
      timezone,
      slotIntervalMinutes: PUBLIC_SCHEDULE_SLOT_INTERVAL_MINUTES,
      workingHours,
      busyBlocks,
    };
  }
}
