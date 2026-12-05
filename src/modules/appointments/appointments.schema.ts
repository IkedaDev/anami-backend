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
  includePast: z
    .enum(["true", "false"])
    .default("false")
    .openapi({
      example: "false",
      description:
        "Si es 'true' y la petición incluye Authorization: Bearer <jwt>, incluye horarios pasados",
    }),
});

export const availabilityResponseSchema = z.object({
  date: z.string(),
  availableSlots: z
    .array(z.string())
    .openapi({ example: ["08:00", "08:10", "08:20"] }),
});

const MAX_PUBLIC_SCHEDULE_DAYS = 14;

function parseDateOnlyUtcMs(dateStr: string): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export const publicScheduleQuerySchema = z
  .object({
    from: z
      .string()
      .date("El parámetro 'from' debe tener formato YYYY-MM-DD válido")
      .openapi({ example: "2026-12-07", description: "Start date (YYYY-MM-DD)" }),
    to: z
      .string()
      .date("El parámetro 'to' debe tener formato YYYY-MM-DD válido")
      .openapi({ example: "2026-12-13", description: "End date (YYYY-MM-DD)" }),
  })
  .superRefine((data, ctx) => {
    const fromMs = parseDateOnlyUtcMs(data.from);
    const toMs = parseDateOnlyUtcMs(data.to);
    const diffDays = Math.round((toMs - fromMs) / 86_400_000);

    if (diffDays < 0) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "La fecha 'to' debe ser igual o posterior a 'from'.",
      });
    } else if (diffDays > MAX_PUBLIC_SCHEDULE_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: `El rango máximo permitido es de ${MAX_PUBLIC_SCHEDULE_DAYS} días.`,
      });
    }
  });

export const workingHoursBlockSchema = z.object({
  start: z.string().openapi({ example: "09:00" }),
  end: z.string().openapi({ example: "13:00" }),
});

export const workingHoursMapSchema = z.object({
  "0": z.array(workingHoursBlockSchema),
  "1": z.array(workingHoursBlockSchema),
  "2": z.array(workingHoursBlockSchema),
  "3": z.array(workingHoursBlockSchema),
  "4": z.array(workingHoursBlockSchema),
  "5": z.array(workingHoursBlockSchema),
  "6": z.array(workingHoursBlockSchema),
});

export const busyBlockSchema = z.object({
  date: z.string().openapi({ example: "2026-12-07" }),
  start: z.string().openapi({ example: "10:00" }),
  end: z.string().openapi({ example: "11:00" }),
});

export const publicScheduleResponseSchema = z.object({
  timezone: z.string().openapi({ example: "America/Santiago" }),
  slotIntervalMinutes: z.number().int().openapi({ example: 30 }),
  workingHours: workingHoursMapSchema,
  busyBlocks: z.array(busyBlockSchema),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type CreatePublicAppointmentInput = z.infer<typeof createPublicAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type AppointmentResponseDTO = z.infer<typeof appointmentResponseSchema>;
export type PublicAppointmentResponseDTO = z.infer<typeof publicAppointmentResponseSchema>;
export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>;
export type PublicScheduleQueryInput = z.infer<typeof publicScheduleQuerySchema>;
export type WorkingHoursBlockDTO = z.infer<typeof workingHoursBlockSchema>;
export type WorkingHoursMapDTO = z.infer<typeof workingHoursMapSchema>;
export type BusyBlockDTO = z.infer<typeof busyBlockSchema>;
export type PublicScheduleResponseDTO = z.infer<typeof publicScheduleResponseSchema>;
