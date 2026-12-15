import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import type { AppEnv } from "../../core/types";
import { HealthService } from "./health.service";

export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  check = async (c: Context<AppEnv>) => {
    const status = this.healthService.getSystemStatus();
    return ApiResponse.success(c, status, "System is healthy");
  };
}
