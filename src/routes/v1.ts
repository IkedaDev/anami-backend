import { OpenAPIHono } from "@hono/zod-openapi";
import { ApiResponse } from "../core/api-response";
import type { AppEnv } from "../core/types";
import { optionalAuth, protect } from "../middlewares/auth.middleware";
import {
  authLimiter,
  generalLimiter,
  publicBookingLimiter,
} from "../middlewares/rate-limit.middleware";
import {
  appointmentHandlers,
  appointmentRoutes,
} from "../modules/appointments/appointments.routes";
import { authHandlers, authRoutes } from "../modules/auth/auth.routes";
import { clientHandlers, clientRoutes } from "../modules/clients/clients.routes";
import { healthCheckRoute, healthHandler } from "../modules/health/health.routes";
import { reportHandlers, reportRoutes } from "../modules/reports/reports.routes";
import {
  serviceHandlers,
  serviceRoutes,
} from "../modules/services/services.routes";

const v1 = new OpenAPIHono<AppEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      const hasUuidIssue = result.error.issues.some((issue) => {
        const msg = issue.message.toLowerCase();
        return msg.includes("uuid");
      });

      const isPublicScheduleRoute = c.req.path.endsWith(
        "/appointments/public-schedule"
      );
      const status = hasUuidIssue || isPublicScheduleRoute ? 422 : 400;
      const issues = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
        code: issue.code,
      }));

      return ApiResponse.error(
        c,
        hasUuidIssue
          ? "Error de Validación (UUID inválido)"
          : "Error de Validación (Datos inválidos)",
        issues,
        status
      );
    }
  },
});

// Rate limiter general
v1.onError((err, c) => ApiResponse.handleError(c, err));
v1.use("/*", generalLimiter);

// --- RUTAS PÚBLICAS (Web / AnamiCalendar / Auth) ---

v1.openapi(healthCheckRoute, healthHandler);

// v1.use("/auth/login", authLimiter);
// v1.use("/auth/refresh", authLimiter);
// v1.use("/auth/renew", authLimiter);
v1.openapi(authRoutes.login, authHandlers.login);
v1.openapi(authRoutes.refresh, authHandlers.refresh);
v1.openapi(authRoutes.renew, authHandlers.renew);
v1.openapi(authRoutes.logout, authHandlers.logout);

v1.openapi(serviceRoutes.list, serviceHandlers.list);

v1.use("/appointments/availability", optionalAuth);
v1.openapi(appointmentRoutes.availability, appointmentHandlers.availability);
v1.openapi(appointmentRoutes.publicSchedule, appointmentHandlers.publicSchedule);

v1.use("/public/appointments", publicBookingLimiter);
v1.openapi(appointmentRoutes.createPublic, appointmentHandlers.createPublic);

// --- BARRERA PRIVADA (App Mobile: exclusivamente Bearer JWT) ---
v1.use("/*", protect);

// Clients
v1.openapi(clientRoutes.list, clientHandlers.list);
v1.openapi(clientRoutes.listTags, clientHandlers.listTags);
v1.openapi(clientRoutes.getOne, clientHandlers.getOne);
v1.openapi(clientRoutes.create, clientHandlers.create);
v1.openapi(clientRoutes.update, clientHandlers.update);

// Appointments (Privadas)
v1.openapi(appointmentRoutes.list, appointmentHandlers.list);
v1.openapi(appointmentRoutes.create, appointmentHandlers.create);
v1.openapi(appointmentRoutes.update, appointmentHandlers.update);
v1.openapi(appointmentRoutes.delete, appointmentHandlers.delete);

// Reports
v1.openapi(reportRoutes.financial, reportHandlers.financial);

export default v1;
