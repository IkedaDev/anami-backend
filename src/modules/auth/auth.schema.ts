import { z } from "@hono/zod-openapi";

export const loginSchema = z.object({
  email: z.string().email().openapi({ example: "admin@anami.cl" }),
  password: z.string().min(6).openapi({ example: "password123" }),
  tenantSlug: z.string().min(1).optional().openapi({ example: "anami" }),
});

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().min(1).optional(),
    refresh_token: z.string().min(1).optional(),
  })
  .refine(
    (data) => Boolean(data.refreshToken || data.refresh_token),
    "refreshToken es obligatorio"
  );

export const logoutSchema = refreshTokenSchema;

export const authResponseSchema = z.object({
  token: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    fullName: z.string(),
    role: z.string(),
    roles: z.array(z.string()),
  }),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type AuthResponseDTO = z.infer<typeof authResponseSchema>;
