import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import type { AppEnv } from "../../core/types";
import type { LoginInput, RefreshTokenInput } from "./auth.schema";
import { AuthService } from "./auth.service";

export class AuthController {
  constructor(private readonly service: AuthService) { }

  login = async (c: Context<AppEnv>) => {
    const body = c.req.valid("json" as never) as LoginInput;
    const result = await this.service.login(body, c.get("requestId"));
    return ApiResponse.success(c, result, "Login exitoso", 200);
  };

  refresh = async (c: Context<AppEnv>) => {
    const body = c.req.valid("json" as never) as RefreshTokenInput;
    const result = await this.service.refresh(body, c.get("requestId"));
    return ApiResponse.success(c, result, "Token renovado exitosamente", 200);
  };

  logout = async (c: Context<AppEnv>) => {
    const body = c.req.valid("json" as never) as RefreshTokenInput;
    await this.service.logout(body, c.get("requestId"));
    return ApiResponse.success(c, null, "Sesión cerrada exitosamente", 200);
  };
}
