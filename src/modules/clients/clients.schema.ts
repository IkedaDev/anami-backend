import { z } from "@hono/zod-openapi";
import { uuidSchema } from "../../core/validators";

export const createClientSchema = z.object({
  fullName: z.string().min(2).openapi({ example: "Juan Alfaro" }),
  email: z
    .preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().email().optional()
    )
    .openapi({ example: "juan@example.com" }),
  phone: z.string().optional().openapi({ example: "+56912345678" }),
  address: z.string().optional().openapi({ example: "Av. Siempre Viva 123" }),
  rut: z
    .preprocess((val) => (val === "" ? undefined : val), z.string().optional())
    .openapi({ example: "11.222.333-k" }),
  notes: z
    .string()
    .optional()
    .openapi({ example: "Cliente prefiere masajes suaves" }),
});

export const updateClientSchema = createClientSchema.partial();

export const clientIdParamSchema = z.object({
  id: uuidSchema,
});

export const clientResponseSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  rut: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string(),
});

export type CreateClientDTO = z.infer<typeof createClientSchema>;
export type UpdateClientDTO = z.infer<typeof updateClientSchema>;
export type ClientResponseDTO = z.infer<typeof clientResponseSchema>;
