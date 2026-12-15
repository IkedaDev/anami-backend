# Seguridad e Integración con `ikeda-monolith`

## 1. Fuente Única del Contrato Externo

- Antes de agregar o modificar cualquier llamada hacia `ikedadev-platform`, consultar obligatoriamente [.agent/rules/ikeda-api-contract.md](file:///a:/IkedaDev/anami/anami-backend/.agent/rules/ikeda-api-contract.md).
- No inventar endpoints, campos de `Criteria` ni nombres de propiedades que no figuren en ese contrato.

## 2. Routing Unificado (`IKEDA_API_URL`)

- Todas las llamadas salen por `IkedaHttpClient` (`src/infrastructure/ikeda/ikeda.client.ts`) usando una única variable `IKEDA_API_URL` + los prefijos oficiales del monolito:
  - `/identity` (`identity-api`)
  - `/crm` (`crm-api`)
  - `/catalog` (`catalog-api`)
  - `/events` (`events-api`)
  - `/bookings` (`bookings-api`)
- **Prohibido** crear variables de entorno de URL separadas por microservicio.

## 3. Separación Estricta de Credenciales (P0)

El cliente HTTP acepta tres modos excluyentes (`IkedaAuth`): `{ type: "bearer", token }`, `{ type: "apiKey" }` o `{ type: "none" }`. **Jamás** enviar `Authorization` y `X-Api-Key` en la misma petición (`ikeda-monolith` responde `400 Bad Request`).

1. **Rutas Privadas (App Mobile — detrás de `protect` en `src/routes/v1.ts`):**
   - `/v1/clients/*`, `/v1/appointments`, `/v1/appointments/:id`, `/v1/reports/financial`.
   - `protect` (`src/middlewares/auth.middleware.ts`) valida presencia y estructura de JWT (`header.payload.signature`) y guarda `accessToken` en contexto; la verificación RS256/JWKS y RBAC ocurre en `ikeda-monolith`.
   - Reenvían **exclusivamente** `Authorization: Bearer <jwt>`. **Prohibido** usar `IKEDA_PUBLIC_API_KEY` como fallback en rutas privadas.
2. **Rutas Públicas (Web `anami-masoterapia` / `AnamiCalendar`):**
   - `GET /v1/services`, `GET /v1/appointments/availability` (sin `excludeId`) y `POST /v1/public/appointments`.
   - Usan `IKEDA_PUBLIC_API_KEY` (`X-Api-Key`) **solo en servidor**, nunca expuesta al navegador ni en respuestas.
   - Nunca exponer PII (listado de pacientes o agenda con nombres) ni datos financieros en rutas públicas.
3. **Endpoints de Auth (`/v1/auth/*`):**
   - Llaman a `/identity/v1/auth/{login,refresh,logout}` con `{ type: "none" }` (sin `Authorization` ni `X-Api-Key`).

## 4. Rate Limiting (`src/middlewares/rate-limit.middleware.ts`)

- `generalLimiter`: 100 req/min por IP en `/v1/*`.
- `authLimiter`: 5 req/15 min por IP en `/v1/auth/login`, `/v1/auth/refresh` y `/v1/auth/renew`.
- `publicBookingLimiter`: 10 req/15 min por IP en `/v1/public/appointments`.

## 5. Endurecimiento HTTP, CORS y Logs

- **Validación UUID (`422`):** Todo parámetro o ID de recurso de `ikeda-monolith` se valida con `uuidSchema` / `assertValidUuid` (`src/core/validators.ts`) antes de invocar al monolito, respondiendo `422`.
- **Escapado de rutas:** Todos los parámetros de path en `ikeda.client.ts` pasan por `encodeURIComponent`.
- **Timeouts:** Todas las llamadas `fetch` usan `AbortSignal.timeout(env.IKEDA_TIMEOUT_MS)` (mapea timeout a `504` y error de red a `502`).
- **Trazabilidad e Idempotencia:**
  - `httpLogger` propaga o genera `X-Request-Id`, lo envía a `ikeda-monolith` y lo devuelve en la respuesta.
  - `POST /v1/appointments` y `POST /v1/public/appointments` aceptan y propagan `Idempotency-Key` (o generan UUID v4 si no viene).
- **CORS (`src/server.ts`):** Whitelist explícita (`anami.ikedadev.com`, `temucomasajes.cl`, `qa.temucomasajes.cl`, `localhost:4321` + `CORS_ALLOWED_ORIGINS`) permitiendo `Authorization`, `Idempotency-Key` y `X-Request-Id`.
- **Sanitización obligatoria de logs (`src/middlewares/http-logger.middleware.ts`):** Antes de enviar errores 4xx/5xx al logger remoto, `redactSensitive` redacta recursivamente `password`, `current_password`, `new_password`, `token`, `access_token`, `refresh_token`, `refreshtoken`, `authorization` y `x-api-key`.
