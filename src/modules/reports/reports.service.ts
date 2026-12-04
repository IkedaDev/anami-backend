import { ikedaClient, IkedaHttpClient } from "../../infrastructure/ikeda/ikeda.client";
import type { IkedaFilterNode } from "../../infrastructure/ikeda/ikeda.types";
import { extractAnamiMetadata } from "../appointments/pricing";
import type {
  FinancialReportDTO,
  FinancialReportQuery,
} from "./reports.schema";

const REPORT_PAGE_LIMIT = 100; // Max allowed by Ikeda Criteria
const MAX_REPORT_PAGES = 50; // Safety cap: up to 5,000 bookings per report

export class ReportsService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  async getFinancialReport(
    query: FinancialReportQuery,
    accessToken: string,
    requestId?: string
  ): Promise<FinancialReportDTO> {
    const conditions: IkedaFilterNode[] = [
      { field: "starts_at", operator: "gte", value: query.from },
      { field: "starts_at", operator: "lte", value: query.to },
    ];

    if (query.status) {
      conditions.push({ field: "status", operator: "eq", value: query.status });
    } else {
      // Exclude cancelled appointments by default in financial reports
      conditions.push({ field: "status", operator: "neq", value: "CANCELLED" });
    }

    if (query.locationType) {
      conditions.push({
        field: "metadata.location_type",
        operator: "eq",
        value: query.locationType,
      });
    }

    const byLocationType = {
      PARTICULAR: { count: 0, totalPrice: 0, anamiShare: 0, hotelShare: 0 },
      HOTEL: { count: 0, totalPrice: 0, anamiShare: 0, hotelShare: 0 },
      STUDIO: { count: 0, totalPrice: 0, anamiShare: 0, hotelShare: 0 },
    };

    let totalAppointments = 0;
    let totalPrice = 0;
    let anamiShare = 0;
    let hotelShare = 0;

    let page = 1;
    let hasNextPage = true;
    let truncated = false;

    while (hasNextPage) {
      if (page > MAX_REPORT_PAGES) {
        truncated = true;
        break;
      }

      const res = await this.client.searchBookings(
        {
          filter: { and: conditions },
          orderBy: [{ field: "starts_at", direction: "asc" }],
          pagination: { page, limit: REPORT_PAGE_LIMIT },
        },
        {
          auth: { type: "bearer", token: accessToken },
          requestId,
        }
      );

      for (const booking of res.data) {
        const meta = extractAnamiMetadata(booking.metadata, booking.total_price);
        totalAppointments += 1;
        totalPrice += booking.total_price;
        anamiShare += meta.anami_share;
        hotelShare += meta.hotel_share;

        const bucket = byLocationType[meta.location_type];
        bucket.count += 1;
        bucket.totalPrice += booking.total_price;
        bucket.anamiShare += meta.anami_share;
        bucket.hotelShare += meta.hotel_share;
      }

      hasNextPage = res.pagination.has_next_page;
      page += 1;
    }

    return {
      from: query.from,
      to: query.to,
      totalAppointments,
      totalPrice,
      anamiShare,
      hotelShare,
      byLocationType,
      truncated,
    };
  }
}
