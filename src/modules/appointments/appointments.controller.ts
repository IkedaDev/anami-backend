import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import { requireAccessToken, type AppEnv } from "../../core/types";
import { assertValidUuid } from "../../core/validators";
import type {
  AvailabilityQueryInput,
  CreateAppointmentInput,
  CreatePublicAppointmentInput,
  PublicScheduleQueryInput,
  UpdateAppointmentInput,
} from "./appointments.schema";
import { AppointmentsService } from "./appointments.service";

interface ListAppointmentsQuery {
  page: number;
  limit: number;
  from?: string;
  to?: string;
}

export class AppointmentsController {
  constructor(private readonly service: AppointmentsService) {}

  create = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const body = c.req.valid("json" as never) as CreateAppointmentInput;
    const idempotencyKey = c.req.header("idempotency-key")?.trim();

    const created = await this.service.createPrivate(
      body,
      accessToken,
      c.get("requestId"),
      idempotencyKey
    );
    return ApiResponse.success(c, created, "Cita agendada exitosamente", 201);
  };

  createPublic = async (c: Context<AppEnv>) => {
    const body = c.req.valid("json" as never) as CreatePublicAppointmentInput;
    const idempotencyKey = c.req.header("idempotency-key")?.trim();

    const created = await this.service.createPublic(
      body,
      c.get("requestId"),
      idempotencyKey
    );
    return ApiResponse.success(c, created, "Cita agendada exitosamente", 201);
  };

  getAll = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const query = c.req.valid("query" as never) as ListAppointmentsQuery;
    const result = await this.service.findAll(
      accessToken,
      query.page,
      query.limit,
      query.from,
      query.to,
      c.get("requestId")
    );
    return ApiResponse.successPaginated(c, result, "Success", 200);
  };

  update = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const id = assertValidUuid(c.req.param("id"), "id");
    const body = c.req.valid("json" as never) as UpdateAppointmentInput;
    const updated = await this.service.update(
      id,
      body,
      accessToken,
      c.get("requestId")
    );
    return ApiResponse.success(c, updated, "Cita actualizada exitosamente", 200);
  };

  delete = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const id = assertValidUuid(c.req.param("id"), "id");
    await this.service.cancel(id, accessToken, c.get("requestId"));
    return ApiResponse.success(c, null, "Cita cancelada exitosamente", 200);
  };

  getAvailability = async (c: Context<AppEnv>) => {
    const query = c.req.valid("query" as never) as AvailabilityQueryInput;
    const result = await this.service.getAvailability(
      query.date,
      query.durationMinutes,
      query.excludeId,
      c.get("accessToken"),
      c.get("requestId"),
      query.includePast === "true"
    );
    return ApiResponse.success(c, result, "Success", 200);
  };

  getPublicSchedule = async (c: Context<AppEnv>) => {
    const query = c.req.valid("query" as never) as PublicScheduleQueryInput;
    const result = await this.service.getPublicSchedule(
      query.from,
      query.to,
      c.get("requestId")
    );
    return ApiResponse.success(c, result, "Success", 200);
  };
}
