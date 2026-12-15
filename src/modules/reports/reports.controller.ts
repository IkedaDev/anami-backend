import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import { requireAccessToken, type AppEnv } from "../../core/types";
import type { FinancialReportQuery } from "./reports.schema";
import { ReportsService } from "./reports.service";

export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  getFinancial = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const query = c.req.valid("query" as never) as FinancialReportQuery;
    const report = await this.service.getFinancialReport(
      query,
      accessToken,
      c.get("requestId")
    );
    return ApiResponse.success(c, report, "Reporte financiero generado", 200);
  };
}
