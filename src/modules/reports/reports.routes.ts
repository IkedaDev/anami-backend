import { createRoute, z } from "@hono/zod-openapi";
import { ReportsController } from "./reports.controller";
import {
  financialReportQuerySchema,
  financialReportResponseSchema,
} from "./reports.schema";
import { ReportsService } from "./reports.service";

const service = new ReportsService();
const controller = new ReportsController(service);

const financialRoute = createRoute({
  method: "get",
  path: "/reports/financial",
  tags: ["Reports"],
  summary: "Financial summary report (Private)",
  description:
    "Aggregates totalPrice, anamiShare and hotelShare across all matching bookings in the date range.",
  request: {
    query: financialReportQuerySchema,
  },
  responses: {
    200: {
      description: "Financial report",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: financialReportResponseSchema,
          }),
        },
      },
    },
  },
});

export const reportRoutes = {
  financial: financialRoute,
};

export const reportHandlers = {
  financial: controller.getFinancial,
};
