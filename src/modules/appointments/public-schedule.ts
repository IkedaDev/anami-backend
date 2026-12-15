import type {
  IkedaCalendar,
  IkedaEventInstance,
  IkedaWorkingHoursValue,
} from "../../infrastructure/ikeda/ikeda.types";
import type {
  BusyBlockDTO,
  WorkingHoursBlockDTO,
  WorkingHoursMapDTO,
} from "./appointments.schema";

export const CALENDAR_CACHE_TTL_MS = 5 * 60 * 1000;
export const PUBLIC_SCHEDULE_SLOT_INTERVAL_MINUTES = 30;
export const DEFAULT_CALENDAR_TIMEZONE = "America/Santiago";

interface CachedCalendarEntry {
  calendar: IkedaCalendar;
  expiresAt: number;
}

const calendarCache = new Map<string, CachedCalendarEntry>();

export function getCachedCalendar(
  calendarId: string,
  nowMs = Date.now()
): IkedaCalendar | null {
  const entry = calendarCache.get(calendarId);
  if (!entry) return null;
  if (nowMs >= entry.expiresAt) {
    calendarCache.delete(calendarId);
    return null;
  }
  return entry.calendar;
}

export function setCachedCalendar(
  calendarId: string,
  calendar: IkedaCalendar,
  nowMs = Date.now()
): void {
  calendarCache.set(calendarId, {
    calendar,
    expiresAt: nowMs + CALENDAR_CACHE_TTL_MS,
  });
}

export function resetCalendarCache(): void {
  calendarCache.clear();
}

const DAY_KEY_MAP: Record<string, keyof WorkingHoursMapDTO> = {
  "0": "0",
  sun: "0",
  sunday: "0",
  "1": "1",
  mon: "1",
  monday: "1",
  "2": "2",
  tue: "2",
  tuesday: "2",
  "3": "3",
  wed: "3",
  wednesday: "3",
  "4": "4",
  thu: "4",
  thursday: "4",
  "5": "5",
  fri: "5",
  friday: "5",
  "6": "6",
  sat: "6",
  saturday: "6",
};

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

function normalizeTimeHHmm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = TIME_PATTERN.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes !== 0) return null;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}`;
}

function normalizeBlockList(raw: unknown): WorkingHoursBlockDTO[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const result: WorkingHoursBlockDTO[] = [];

  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const start = normalizeTimeHHmm(record.start);
    const end = normalizeTimeHHmm(record.end);
    if (start && end && start < end) {
      result.push({ start, end });
    }
  }

  return result.sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Normalizes events-api `working_hours` (mon..sun, monday..sunday, or "0".."6",
 * single object or array of blocks) into a deterministic "0" (Sunday) .. "6" (Saturday) map.
 */
export function normalizeWorkingHours(
  raw: IkedaWorkingHoursValue | undefined
): WorkingHoursMapDTO {
  const normalized: WorkingHoursMapDTO = {
    "0": [],
    "1": [],
    "2": [],
    "3": [],
    "4": [],
    "5": [],
    "6": [],
  };

  if (!raw || typeof raw !== "object") {
    return normalized;
  }

  for (const [key, value] of Object.entries(raw)) {
    const targetDay = DAY_KEY_MAP[key.trim().toLowerCase()];
    if (!targetDay) continue;
    const blocks = normalizeBlockList(value);
    if (blocks.length > 0) {
      normalized[targetDay] = [...normalized[targetDay], ...blocks].sort(
        (a, b) => a.start.localeCompare(b.start)
      );
    }
  }

  return normalized;
}

interface ZonedDateTimeParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
}

function getZonedDateTimeParts(
  isoString: string,
  timeZone: string
): ZonedDateTimeParts | null {
  const dateObj = new Date(isoString);
  if (Number.isNaN(dateObj.getTime())) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(dateObj);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  const hour = parts.find((p) => p.type === "hour")?.value;
  const minute = parts.find((p) => p.type === "minute")?.value;

  if (!year || !month || !day || !hour || !minute) return null;

  const normalizedHour = hour === "24" ? "00" : hour;
  return {
    date: `${year}-${month}-${day}`,
    time: `${normalizedHour}:${minute}`,
  };
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = next.getUTCFullYear();
  const nm = (next.getUTCMonth() + 1).toString().padStart(2, "0");
  const nd = next.getUTCDate().toString().padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

/**
 * Converts active events from events-api into PII-free busy blocks `{ date, start, end }`
 * in the calendar's timezone, splitting events that cross midnight and clamping to [from, to].
 */
export function buildBusyBlocks(
  events: IkedaEventInstance[],
  timeZone: string,
  fromDate: string,
  toDate: string
): BusyBlockDTO[] {
  const blocks: BusyBlockDTO[] = [];

  for (const event of events) {
    if (event.status === "CANCELLED") continue;

    const startMs = Date.parse(event.time_range.starts_at);
    const endMs = Date.parse(event.time_range.ends_at);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs >= endMs) {
      continue;
    }

    const startLocal = getZonedDateTimeParts(event.time_range.starts_at, timeZone);
    const endLocal = getZonedDateTimeParts(event.time_range.ends_at, timeZone);
    if (!startLocal || !endLocal) continue;

    if (startLocal.date === endLocal.date) {
      if (
        startLocal.date >= fromDate &&
        startLocal.date <= toDate &&
        startLocal.time < endLocal.time
      ) {
        blocks.push({
          date: startLocal.date,
          start: startLocal.time,
          end: endLocal.time,
        });
      }
      continue;
    }

    // Event crosses midnight (1 or more days)
    let cursor = startLocal.date;
    let safetyDays = 0;
    while (cursor <= endLocal.date && safetyDays < 366) {
      const isFirst = cursor === startLocal.date;
      const isLast = cursor === endLocal.date;

      const blockStart = isFirst ? startLocal.time : "00:00";
      const blockEnd = isLast ? endLocal.time : "24:00";

      if (
        cursor >= fromDate &&
        cursor <= toDate &&
        blockStart < blockEnd
      ) {
        blocks.push({
          date: cursor,
          start: blockStart,
          end: blockEnd,
        });
      }

      if (isLast) break;
      cursor = addOneDay(cursor);
      safetyDays += 1;
    }
  }

  return blocks.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end)
  );
}
