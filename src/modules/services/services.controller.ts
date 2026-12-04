import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import type { AppEnv } from "../../core/types";
import { ServicesService } from "./services.service";

export class ServicesController {
  constructor(private readonly service: ServicesService) {}

  getAll = async (c: Context<AppEnv>) => {
    const services = await this.service.findAll(c.get("requestId"));
    return ApiResponse.success(c, services, "Success", 200);
  };
}
