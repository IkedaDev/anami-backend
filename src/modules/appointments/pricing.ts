import { HTTPException } from "hono/http-exception";
import type {
  IkedaBookingItemInput,
  IkedaCatalogItem,
} from "../../infrastructure/ikeda/ikeda.types";
import type { LocationType } from "./appointments.schema";

export const HOTEL_COMMISSION_RATE = 0.4;

export interface AnamiBookingMetadata extends Record<string, unknown> {
  location_type: LocationType;
  anami_share: number;
  hotel_share: number;
}

export interface PricingCalculationResult {
  locationType: LocationType;
  totalPrice: number;
  anamiShare: number;
  hotelShare: number;
  durationMinutes: number;
  bookingItems: IkedaBookingItemInput[];
  metadata: AnamiBookingMetadata;
}

/**
 * Pure domain calculation for Anami pricing and revenue split:
 * - All services are priced and timed strictly from catalog-api (`base_price`, `duration_minutes`).
 * - If any selected service ID matches `hotelServiceIds` (configured via IKEDA_HOTEL_SERVICE_IDS),
 *   `locationType` is automatically set to `HOTEL`.
 * - For hotel services: Hotel receives 40% and Anami receives 60%.
 * - For non-hotel services (PARTICULAR / STUDIO): Anami receives 100% (Hotel 0%).
 */
export function calculateAppointmentPricing(params: {
  catalogItems: IkedaCatalogItem[];
  hotelServiceIds: ReadonlySet<string>;
  requestedLocationType?: LocationType;
}): PricingCalculationResult {
  const { catalogItems, hotelServiceIds, requestedLocationType } = params;

  if (catalogItems.length === 0) {
    throw new HTTPException(400, {
      message: "Debe seleccionar al menos un servicio.",
    });
  }

  let totalPrice = 0;
  let durationMinutes = 0;
  let hotelItemsTotal = 0;
  let hasHotelService = false;

  const bookingItems: IkedaBookingItemInput[] = catalogItems.map((item) => {
    const isHotelItem = hotelServiceIds.has(item.id);
    if (isHotelItem) {
      hasHotelService = true;
      hotelItemsTotal += item.base_price;
    }

    const duration = item.duration_minutes ?? 50;
    totalPrice += item.base_price;
    durationMinutes += duration;

    return {
      catalog_item_id: item.id,
      name_snapshot: item.name,
      unit_price_snapshot: item.base_price,
      quantity: 1,
      tax_rate_bps: item.tax_rate_bps,
      tax_included: item.tax_included,
      duration_minutes_snapshot: duration,
      buffer_minutes_snapshot: item.buffer_minutes ?? 0,
    };
  });

  const locationType: LocationType = hasHotelService
    ? "HOTEL"
    : requestedLocationType === "STUDIO"
      ? "STUDIO"
      : "PARTICULAR";

  const hotelShare = Math.round(hotelItemsTotal * HOTEL_COMMISSION_RATE);
  const anamiShare = totalPrice - hotelShare;

  return {
    locationType,
    totalPrice,
    anamiShare,
    hotelShare,
    durationMinutes,
    bookingItems,
    metadata: {
      location_type: locationType,
      anami_share: anamiShare,
      hotel_share: hotelShare,
    },
  };
}

export function extractAnamiMetadata(
  metadata: Record<string, unknown> | undefined,
  fallbackTotalPrice: number
): AnamiBookingMetadata {
  const meta = metadata ?? {};
  const rawLoc = meta["location_type"];
  const locationType: LocationType =
    rawLoc === "HOTEL" || rawLoc === "STUDIO" || rawLoc === "PARTICULAR"
      ? rawLoc
      : "PARTICULAR";

  const hotelShare =
    typeof meta["hotel_share"] === "number" ? meta["hotel_share"] : 0;
  const anamiShare =
    typeof meta["anami_share"] === "number"
      ? meta["anami_share"]
      : fallbackTotalPrice - hotelShare;

  return {
    location_type: locationType,
    anami_share: anamiShare,
    hotel_share: hotelShare,
  };
}
