import { z } from "@hono/zod-openapi";
import {
  AppointmentStatusSchema,
  LocationTypeSchema,
} from "../appointments/appointments.schema";

export const financialReportQuerySchema = z.object({
  from: z
    .string()
    .datetime()
    .openapi({ example: "2026-12-01T00:00:00Z" }),
  to: z
    .string()
    .datetime()
    .openapi({ example: "2026-12-31T23:59:59Z" }),
  locationType: LocationTypeSchema.optional(),
  status: AppointmentStatusSchema.optional(),
});

const locationBreakdownItemSchema = z.object({
  count: z.number(),
  totalPrice: z.number(),
  anamiShare: z.number(),
  hotelShare: z.number(),
});

export const financialReportResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  totalAppointments: z.number(),
  totalPrice: z.number(),
  anamiShare: z.number(),
  hotelShare: z.number(),
  byLocationType: z.object({
    PARTICULAR: locationBreakdownItemSchema,
    HOTEL: locationBreakdownItemSchema,
    STUDIO: locationBreakdownItemSchema,
  }),
  truncated: z.boolean(),
});

export type FinancialReportQuery = z.infer<typeof financialReportQuerySchema>;
export type FinancialReportDTO = z.infer<typeof financialReportResponseSchema>;
