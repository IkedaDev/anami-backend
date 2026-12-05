import { createRoute, z } from "@hono/zod-openapi";
import { paginationQuerySchema } from "../../core/pagination";
import { AppointmentsController } from "./appointments.controller";
import {
  appointmentIdParamSchema,
  appointmentResponseSchema,
  availabilityQuerySchema,
  availabilityResponseSchema,
  createAppointmentSchema,
  createPublicAppointmentSchema,
  publicAppointmentResponseSchema,
  publicScheduleQuerySchema,
  publicScheduleResponseSchema,
  updateAppointmentSchema,
} from "./appointments.schema";
import { AppointmentsService } from "./appointments.service";

const service = new AppointmentsService();
const controller = new AppointmentsController(service);

const createRouteDef = createRoute({
  method: "post",
  path: "/appointments",
  tags: ["Appointments"],
  summary: "Schedule a new appointment (Private - Mobile App)",
  description:
    "Calculates price, duration, Anami/Hotel share and reserves slot atomically with compensation.",
  request: {
    body: {
      content: {
        "application/json": { schema: createAppointmentSchema },
      },
    },
  },
  responses: {
    201: {
      description: "Appointment scheduled successfully",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: appointmentResponseSchema,
          }),
        },
      },
    },
    409: { description: "Time slot conflict (Horario ocupado)" },
    400: { description: "Invalid services or bad request" },
    422: { description: "Validation error / Invalid UUID" },
  },
});

const createPublicRouteDef = createRoute({
  method: "post",
  path: "/public/appointments",
  tags: ["Public"],
  summary: "Schedule a public appointment (Web / AnamiCalendar)",
  description:
    "Reuses or creates client in CRM, reserves slot in Events and creates Booking with compensation.",
  request: {
    body: {
      content: {
        "application/json": { schema: createPublicAppointmentSchema },
      },
    },
  },
  responses: {
    201: {
      description: "Public appointment scheduled successfully",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: publicAppointmentResponseSchema,
          }),
        },
      },
    },
    409: { description: "Time slot conflict (Horario ocupado)" },
    400: { description: "Invalid services or bad request" },
    422: { description: "Validation error / Invalid UUID" },
  },
});

const paginatedAppointmentResponse = z.object({
  success: z.boolean(),
  data: z.array(appointmentResponseSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    totalPages: z.number(),
    hasNextPage: z.boolean(),
    hasPreviousPage: z.boolean(),
  }),
});

const listRoute = createRoute({
  method: "get",
  path: "/appointments",
  tags: ["Appointments"],
  summary: "List appointments (Private - Paginated)",
  request: {
    query: paginationQuerySchema.extend({
      from: z
        .string()
        .datetime()
        .optional()
        .openapi({ example: "2026-12-01T00:00:00Z" }),
      to: z
        .string()
        .datetime()
        .optional()
        .openapi({ example: "2026-12-31T23:59:59Z" }),
    }),
  },
  responses: {
    200: {
      description: "List of appointments",
      content: {
        "application/json": {
          schema: paginatedAppointmentResponse,
        },
      },
    },
  },
});

const updateRoute = createRoute({
  method: "patch",
  path: "/appointments/{id}",
  tags: ["Appointments"],
  summary: "Update appointment details",
  request: {
    params: appointmentIdParamSchema,
    body: {
      content: {
        "application/json": { schema: updateAppointmentSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Appointment updated",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: appointmentResponseSchema,
          }),
        },
      },
    },
    404: { description: "Appointment not found" },
    409: { description: "Schedule conflict or terminal status" },
    422: { description: "Invalid UUID" },
  },
});

const deleteRoute = createRoute({
  method: "delete",
  path: "/appointments/{id}",
  tags: ["Appointments"],
  summary: "Cancel an appointment",
  description: "Cancels booking in bookings-api and deletes associated event in events-api.",
  request: {
    params: appointmentIdParamSchema,
  },
  responses: {
    200: {
      description: "Appointment cancelled",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            message: z.string(),
          }),
        },
      },
    },
    404: { description: "Appointment not found" },
    422: { description: "Invalid UUID" },
  },
});

const availabilityRoute = createRoute({
  method: "get",
  path: "/appointments/availability",
  tags: ["Appointments"],
  summary: "Get available time slots",
  description:
    "Returns a list of 10-min interval slots where a service of X duration fits.",
  request: {
    query: availabilityQuerySchema,
  },
  responses: {
    200: {
      description: "Available slots",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: availabilityResponseSchema,
          }),
        },
      },
    },
  },
});

const publicScheduleRoute = createRoute({
  method: "get",
  path: "/appointments/public-schedule",
  tags: ["Public"],
  security: [],
  summary: "Get public weekly schedule (working hours + PII-free busy blocks)",
  description:
    "Returns calendar timezone, normalized working hours (0=Sunday..6=Saturday) and PII-free busy blocks for a date range up to 14 days.",
  request: {
    query: publicScheduleQuerySchema,
  },
  responses: {
    200: {
      description: "Public weekly schedule",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: publicScheduleResponseSchema,
          }),
        },
      },
    },
    422: { description: "Invalid date format or range exceeds 14 days" },
  },
});

export const appointmentRoutes = {
  create: createRouteDef,
  createPublic: createPublicRouteDef,
  list: listRoute,
  update: updateRoute,
  delete: deleteRoute,
  availability: availabilityRoute,
  publicSchedule: publicScheduleRoute,
};

export const appointmentHandlers = {
  create: controller.create,
  createPublic: controller.createPublic,
  list: controller.getAll,
  update: controller.update,
  delete: controller.delete,
  availability: controller.getAvailability,
  publicSchedule: controller.getPublicSchedule,
};
