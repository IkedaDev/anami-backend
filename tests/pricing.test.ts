import { describe, expect, it } from "vitest";
import type { IkedaCatalogItem } from "../src/infrastructure/ikeda/ikeda.types";
import { calculateAppointmentPricing } from "../src/modules/appointments/pricing";
import { TEST_IDS } from "./helpers/mock-ikeda";

const hotelServiceIds = new Set([
  TEST_IDS.serviceHotel20Id,
  TEST_IDS.serviceHotel40Id,
]);

function makeService(
  id: string,
  name: string,
  base_price: number,
  duration_minutes: number
): IkedaCatalogItem {
  return {
    id,
    tenant_id: TEST_IDS.tenantId,
    category_id: null,
    sku: null,
    name,
    description: null,
    image_url: null,
    gallery_urls: [],
    base_price,
    currency: "CLP",
    tax_rate_bps: 0,
    tax_included: true,
    item_type: "SERVICE",
    duration_minutes,
    buffer_minutes: 0,
    is_active: true,
    metadata: {},
    variants: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    deleted_at: null,
  };
}

describe("Anami Pricing & Auto-HOTEL Detection Rules", () => {
  it("PARTICULAR (default): sums catalog services with 100% Anami / 0% Hotel", () => {
    const result = calculateAppointmentPricing({
      catalogItems: [
        makeService(TEST_IDS.serviceDescontracturanteId, "Descontracturante", 17000, 40),
        makeService(TEST_IDS.serviceMixtoId, "Mixto", 15000, 40),
      ],
      hotelServiceIds,
    });

    expect(result.locationType).toBe("PARTICULAR");
    expect(result.totalPrice).toBe(32000);
    expect(result.anamiShare).toBe(32000);
    expect(result.hotelShare).toBe(0);
    expect(result.durationMinutes).toBe(80);
    expect(result.bookingItems).toHaveLength(2);
    expect(result.metadata).toEqual({
      location_type: "PARTICULAR",
      anami_share: 32000,
      hotel_share: 0,
    });
  });

  it("STUDIO: preserves STUDIO when requested and no hotel service is included", () => {
    const result = calculateAppointmentPricing({
      catalogItems: [
        makeService(TEST_IDS.serviceMixtoId, "Mixto", 15000, 40),
      ],
      hotelServiceIds,
      requestedLocationType: "STUDIO",
    });

    expect(result.locationType).toBe("STUDIO");
    expect(result.totalPrice).toBe(15000);
    expect(result.anamiShare).toBe(15000);
    expect(result.hotelShare).toBe(0);
    expect(result.metadata.location_type).toBe("STUDIO");
  });

  it("HOTEL auto-detected for 1st hotel service (20 min): 40% hotel / 60% Anami", () => {
    const result = calculateAppointmentPricing({
      catalogItems: [
        makeService(TEST_IDS.serviceHotel20Id, "Masaje Hotel 20 min", 10000, 20),
      ],
      hotelServiceIds,
      requestedLocationType: "PARTICULAR", // Ignored because service is a hotel service
    });

    expect(result.locationType).toBe("HOTEL");
    expect(result.totalPrice).toBe(10000);
    expect(result.hotelShare).toBe(4000);
    expect(result.anamiShare).toBe(6000);
    expect(result.durationMinutes).toBe(20);
    expect(result.metadata).toEqual({
      location_type: "HOTEL",
      anami_share: 6000,
      hotel_share: 4000,
    });
  });

  it("HOTEL auto-detected for 2nd hotel service (40 min): 40% hotel / 60% Anami", () => {
    const result = calculateAppointmentPricing({
      catalogItems: [
        makeService(TEST_IDS.serviceHotel40Id, "Masaje Hotel 40 min", 20000, 40),
      ],
      hotelServiceIds,
    });

    expect(result.locationType).toBe("HOTEL");
    expect(result.totalPrice).toBe(20000);
    expect(result.hotelShare).toBe(8000);
    expect(result.anamiShare).toBe(12000);
    expect(result.durationMinutes).toBe(40);
  });

  it("throws 400 when catalogItems is empty", () => {
    expect(() =>
      calculateAppointmentPricing({
        catalogItems: [],
        hotelServiceIds,
      })
    ).toThrow();
  });
});
