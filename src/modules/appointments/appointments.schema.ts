import { z } from "@hono/zod-openapi";
import { uuidSchema } from "../../core/validators";

export const LocationTypeSchema = z.enum(["PARTICULAR", "HOTEL", "STUDIO"]);
export type LocationType = z.infer<typeof LocationTypeSchema>;

export const AppointmentStatusSchema = z.enum([
  "PENDING",
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
]);
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;

export const createAppointmentSchema = z.object({
  clientId: uuidSchema,
  startsAt: z.string().datetime(),
  serviceIds: z.array(uuidSchema).min(1, "Debe seleccionar al menos un servicio"),
  locationType: LocationTypeSchema.optional(),
  notes: z.string().max(1000).optional(),
});

export const publicClientInputSchema = z.object({
  fullName: z.string().min(2).max(120).openapi({ example: "Juan Alfaro" }),
  email: z
    .preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().email().optional()
    )
    .openapi({ example: "juan@example.com" }),
  phone: z.string().min(6).max(30).optional().openapi({ example: "+56912345678" }),
  rut: z
    .preprocess((val) => (val === "" ? undefined : val), z.string().min(6).max(20).optional())
    .openapi({ example: "19158143-1" }),
  address: z.string().max(250).optional(),
  notes: z.string().max(500).optional(),
});

export const createPublicAppointmentSchema = z.object({
  client: publicClientInputSchema,
  startsAt: z.string().datetime(),
  serviceIds: z.array(uuidSchema).min(1, "Debe seleccionar al menos un servicio"),
  notes: z.string().max(1000).optional(),
});

export const updateAppointmentSchema = z.object({
  startsAt: z.string().datetime().optional(),
  serviceIds: z.array(uuidSchema).min(1).optional(),
  locationType: LocationTypeSchema.optional(),
  status: AppointmentStatusSchema.optional(),
  notes: z.string().max(1000).optional(),
});

export const appointmentIdParamSchema = z.object({
  id: uuidSchema,
});

export const appointmentResponseSchema = z.object({
  id: z.string().uuid(),
  bookingCode: z.string().optional(),
  eventId: z.string().uuid().nullable().optional(),
  startsAt: z.string(),
  endsAt: z.string(),
  durationMinutes: z.number(),
  status: AppointmentStatusSchema,
  locationType: LocationTypeSchema,
  totalPrice: z.number(),
  anamiShare: z.number(),
  hotelShare: z.number(),
  notes: z.string().nullable().optional(),
  client: z.object({
    id: z.string().uuid().optional(),
    fullName: z.string(),
  }),
  items: z.array(
    z.object({
      serviceId: z.string().uuid().optional(),
      service: z.object({ name: z.string() }),
      priceAtTime: z.number(),
    })
  ),
});

export const publicAppointmentResponseSchema = appointmentResponseSchema.omit({
  anamiShare: true,
  hotelShare: true,
});

export const availabilityQuerySchema = z.object({
  date: z
    .string()
    .date()
    .openapi({ example: "2026-12-05", description: "Format YYYY-MM-DD" }),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(10)
    .max(480)
    .default(40)
    .openapi({ example: 40 }),
  excludeId: uuidSchema
    .optional()
    .openapi({ description: "UUID de la cita (booking) a ignorar al reprogramar" }),
});

export const availabilityResponseSchema = z.object({
  date: z.string(),
  availableSlots: z
    .array(z.string())
    .openapi({ example: ["08:00", "08:10", "08:20"] }),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type CreatePublicAppointmentInput = z.infer<typeof createPublicAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type AppointmentResponseDTO = z.infer<typeof appointmentResponseSchema>;
export type PublicAppointmentResponseDTO = z.infer<typeof publicAppointmentResponseSchema>;
export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>;
