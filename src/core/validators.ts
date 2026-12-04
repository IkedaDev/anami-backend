import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z
  .string()
  .regex(UUID_REGEX, "Debe ser un UUID válido")
  .openapi({ example: "123e4567-e89b-12d3-a456-426614174000" });

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function assertValidUuid(
  value: string | undefined,
  fieldName = "id"
): string {
  if (!value || !isValidUuid(value)) {
    throw new HTTPException(422, {
      message: `El parámetro '${fieldName}' debe ser un UUID válido.`,
    });
  }
  return value;
}
