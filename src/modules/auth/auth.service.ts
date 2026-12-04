import { getEnv } from "../../config/env";
import { ikedaClient, IkedaHttpClient } from "../../infrastructure/ikeda/ikeda.client";
import type { IkedaAuthTokenResponse } from "../../infrastructure/ikeda/ikeda.types";
import type { AuthResponseDTO, LoginInput, RefreshTokenInput } from "./auth.schema";

function mapAuthResponse(raw: IkedaAuthTokenResponse): AuthResponseDTO {
  const primaryRole = raw.user.roles[0] ?? "USER";
  return {
    token: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresIn: raw.expires_in,
    user: {
      id: raw.user.id,
      email: raw.user.email,
      fullName: raw.user.full_name,
      role: primaryRole,
      roles: raw.user.roles,
    },
  };
}

export class AuthService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  async login(data: LoginInput, requestId?: string): Promise<AuthResponseDTO> {
    const env = getEnv();
    const res = await this.client.login(
      {
        email: data.email,
        password: data.password,
        tenant_slug: data.tenantSlug ?? env.IKEDA_TENANT_SLUG,
      },
      requestId
    );
    return mapAuthResponse(res.data);
  }

  async refresh(
    data: RefreshTokenInput,
    requestId?: string
  ): Promise<AuthResponseDTO> {
    const refreshToken = (data.refreshToken ?? data.refresh_token) as string;
    const res = await this.client.refreshToken(
      { refresh_token: refreshToken },
      requestId
    );
    return mapAuthResponse(res.data);
  }

  async logout(data: RefreshTokenInput, requestId?: string): Promise<void> {
    const refreshToken = (data.refreshToken ?? data.refresh_token) as string;
    await this.client.logout({ refresh_token: refreshToken }, requestId);
  }
}
