import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/server";
import {
  applyTestEnv,
  FAKE_JWT,
  ikedaError,
  ikedaOk,
  installFetchMock,
  TEST_ENV,
  TEST_IDS,
} from "./helpers/mock-ikeda";

describe("Auth Module (delegated to identity-api)", () => {
  beforeEach(() => {
    applyTestEnv();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POST /v1/auth/login injects IKEDA_TENANT_SLUG and maps token + user DTO", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/identity/v1/auth/login") {
        return ikedaOk({
          access_token: FAKE_JWT,
          refresh_token: "rt_abc123",
          token_type: "Bearer",
          expires_in: 3600,
          refresh_expires_in: 604800,
          user: {
            id: TEST_IDS.userId,
            tenant_id: TEST_IDS.tenantId,
            email: "terapeuta@anami.cl",
            full_name: "Anami Masoterapeuta",
            roles: ["tenant:admin"],
            must_change_password: false,
          },
        });
      }
      return ikedaError(404, "Not found");
    });

    const res = await app.request("/v1/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "10.0.0.1",
      },
      body: JSON.stringify({
        email: "terapeuta@anami.cl",
        password: "secretPassword",
      }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual({
      token: FAKE_JWT,
      refreshToken: "rt_abc123",
      expiresIn: 3600,
      user: {
        id: TEST_IDS.userId,
        email: "terapeuta@anami.cl",
        fullName: "Anami Masoterapeuta",
        role: "tenant:admin",
        roles: ["tenant:admin"],
      },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      email: "terapeuta@anami.cl",
      password: "secretPassword",
      tenant_slug: TEST_ENV.IKEDA_TENANT_SLUG,
    });
    expect(calls[0].headers["x-api-key"]).toBeUndefined();
    expect(calls[0].headers["authorization"]).toBeUndefined();
  });

  it("POST /v1/auth/renew delegates to /identity/v1/auth/refresh", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/identity/v1/auth/refresh") {
        return ikedaOk({
          access_token: FAKE_JWT,
          refresh_token: "rt_rotated_999",
          token_type: "Bearer",
          expires_in: 3600,
          refresh_expires_in: 604800,
          user: {
            id: TEST_IDS.userId,
            tenant_id: TEST_IDS.tenantId,
            email: "terapeuta@anami.cl",
            full_name: "Anami Masoterapeuta",
            roles: ["tenant:admin"],
            must_change_password: false,
          },
        });
      }
      return ikedaError(404, "Not found");
    });

    const res = await app.request("/v1/auth/renew", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "10.0.0.2",
      },
      body: JSON.stringify({ refreshToken: "rt_abc123" }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.refreshToken).toBe("rt_rotated_999");
    expect(calls[0].body).toEqual({ refresh_token: "rt_abc123" });
  });

  it("POST /v1/auth/logout delegates to /identity/v1/auth/logout", async () => {
    const { calls } = installFetchMock((call) => {
      if (call.method === "POST" && call.path === "/identity/v1/auth/logout") {
        return ikedaOk(null);
      }
      return ikedaError(404, "Not found");
    });

    const res = await app.request("/v1/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "10.0.0.3",
      },
      body: JSON.stringify({ refresh_token: "rt_abc123" }),
    });

    expect(res.status).toBe(200);
    expect(calls[0].body).toEqual({ refresh_token: "rt_abc123" });
  });

  it("propagates 401 on invalid credentials", async () => {
    installFetchMock(() => ikedaError(401, "Invalid email or password"));

    const res = await app.request("/v1/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "10.0.0.4",
      },
      body: JSON.stringify({
        email: "wrong@anami.cl",
        password: "wrongPassword",
      }),
    });

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.message).toBe("Invalid email or password");
  });
});
