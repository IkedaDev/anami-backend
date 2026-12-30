# Anami BFF — Memoria Maestra (`anami-backend`)

BFF **100% stateless** (sin Prisma ni base de datos propia) en **TypeScript + Hono + Zod + `pnpm`** para **Anami Masoterapia**. Consume `ikedadev-platform` a través de **`ikeda-monolith`** bajo una única URL base (`IKEDA_API_URL`).

## 1. Frontera de Responsabilidades

- **SÍ vive aquí:**
  - Lógica exclusiva de Anami: detección automática de `HOTEL` según `IKEDA_HOTEL_SERVICE_IDS`, cálculo de reparto (`anamiShare` / `hotelShare`), disponibilidad (`08:00`–`23:00`, cada 10 min), orquestación atómica con compensación y reportes financieros.
  - Rutas privadas para la **App Mobile de la masoterapeuta** (`Authorization: Bearer <jwt>`).
  - Lectura pública de catálogo (`GET /v1/services`) y disponibilidad híbrida (`GET /v1/appointments/availability`) para compatibilidad con la App Mobile (`IKEDA_PUBLIC_API_KEY` solo en servidor cuando no llega `Bearer`).
- **NO vive aquí:**
  - Base de datos propia, Prisma o credenciales SQL.
  - CRUDs administrativos de catálogo o usuarios (viven en el Portal SaaS de `ikedadev-platform`).
  - Rutas públicas de la web `anami-masoterapia` (blog, secciones, ofertas, portal B2C y disponibilidad `/api/booking/availability` viven en Astro SSR/SSG vía `@ikedadev/sdk`).

## 2. Mapa del Repositorio

```text
src/
├── index.ts / server.ts              # Bootstrap Node/Hono, CORS, OpenAPI (/doc), Swagger UI (/reference)
├── config/env.ts                     # Validación Zod de variables de entorno
├── core/                             # api-response, pagination, types, validators (UUID 422), remote-logger
├── infrastructure/ikeda/             # ikeda.client.ts, ikeda.types.ts, ikeda.errors.ts
├── middlewares/                      # auth (protect/optionalAuth), rate-limit, http-logger (redactado)
├── routes/v1.ts                      # Registro de rutas /v1 y barrera pública/privada
└── modules/
    ├── health/                       # GET /v1/health
    ├── auth/                         # login, refresh, renew, logout -> /identity/v1/auth/*
    ├── services/                     # GET /v1/services (solo lectura) -> /catalog/v1/items/search
    ├── clients/                      # list, getOne, create, update -> /crm/v1/clients/*
    ├── appointments/                 # pricing.ts, mapper, service (orquestación + compensación), routes
    └── reports/                      # GET /v1/reports/financial -> /bookings/v1/bookings/search
tests/
├── helpers/mock-ikeda.ts             # Mock tipado de fetch y fixtures del contrato Ikeda
└── {auth,pricing,appointments,reports,security}.test.ts
```

## 3. Endpoints Actuales

| Acceso / Auth | Método y Ruta | Destino en `ikeda-monolith` |
| :--- | :--- | :--- |
| Sistema | `GET /doc`, `GET /reference`, `GET /v1/health` | Local (OpenAPI / Swagger UI / Health) |
| Pública (sin API Key) | `POST /v1/auth/login` (`authLimiter`) | `POST /identity/v1/auth/login` |
| Pública (sin API Key) | `POST /v1/auth/refresh`, `POST /v1/auth/renew` (`authLimiter`) | `POST /identity/v1/auth/refresh` |
| Pública (sin API Key) | `POST /v1/auth/logout` | `POST /identity/v1/auth/logout` |
| Pública (`X-Api-Key`) | `GET /v1/services` | `POST /catalog/v1/items/search` |
| Híbrida (`X-Api-Key` / `Bearer`) | `GET /v1/appointments/availability` (`excludeId` exige `Bearer`) | `GET /bookings/v1/bookings/{id}` + `GET /events/v1/events` |
| Privada (`Bearer <jwt>`) | `GET/POST /v1/clients`, `GET/PATCH /v1/clients/:id` | `POST /crm/v1/clients/search`, `POST/GET/PATCH /crm/v1/clients` |
| Privada (`Bearer <jwt>`) | `GET /v1/appointments` | `POST /bookings/v1/bookings/search` + batch `crm` |
| Privada (`Bearer <jwt>`) | `POST /v1/appointments` | `crm` get → `catalog` batch → `events` → `bookings` |
| Privada (`Bearer <jwt>`) | `PATCH /v1/appointments/:id` | `GET/PATCH /bookings` (+ `/status`) + `PATCH/DELETE /events` |
| Privada (`Bearer <jwt>`) | `DELETE /v1/appointments/:id` | `PATCH /bookings/{id}/status` (`CANCELLED`) + `DELETE /events/{id}` |
| Privada (`Bearer <jwt>`) | `GET /v1/reports/financial` | `POST /bookings/v1/bookings/search` (paginación completa) |

## 4. Variables de Entorno (`src/config/env.ts` y `.env.example`)

| Variable | Requerida | Default | Uso |
| :--- | :---: | :--- | :--- |
| `IKEDA_API_URL` | Sí | — | URL base única de `ikeda-monolith` (sin barra final). |
| `IKEDA_TENANT_SLUG` | Sí | — | Tenant inyectado en `/v1/auth/login` si no lo envía el cliente. |
| `IKEDA_PUBLIC_API_KEY` | Sí | — | API Key de mínimo privilegio **solo** para `GET /v1/services` y fallback sin `Bearer` de `/v1/appointments/availability`. |
| `IKEDA_DEFAULT_CALENDAR_ID` | Sí (UUID) | — | Calendario por defecto en `events-api`. |
| `IKEDA_HOTEL_SERVICE_IDS` | Sí (UUIDs csv) | — | Lista separada por coma de los servicios de hotel en `catalog-api`; activa modo `HOTEL` automático (40%/60%). |
| `IKEDA_TIMEOUT_MS` | No | `10000` | Timeout HTTP (`AbortSignal.timeout`) en ms hacia `ikeda-monolith`. |
| `PORT` | No | `3000` | Puerto del servidor HTTP. |
| `NODE_ENV` | No | `development` | Entorno (`development` / `staging` / `production` / `test`). |
| `API_PUBLIC_PATH` | No | `""` | Prefijo público para documentación OpenAPI/Swagger UI. |
| `CORS_ALLOWED_ORIGINS` | No | — | Orígenes CORS adicionales separados por coma. |
| `LOGGER_SERVICE_URL` | No | — | Endpoint opcional para envío remoto de errores 4xx/5xx. |
| `LOGGER_API_KEY` | No | — | API Key del logger remoto. |

## 5. Comandos Rápidos (`package.json`)

```bash
pnpm install        # Instala dependencias (pnpm@11.1.3)
pnpm dev            # Servidor local con tsx watch src/index.ts
pnpm typecheck      # tsc --noEmit
pnpm test --run     # Suite Vitest 100% stateless (sin DB)
pnpm build          # Compila TypeScript -> dist/
pnpm start          # Ejecuta tsx dist/index.js
```

## 6. Reglas y Workflows (`.agent/`)

- [.agent/rules/ikeda-api-contract.md](file:///a:/IkedaDev/anami/anami-backend/.agent/rules/ikeda-api-contract.md) — Contrato oficial de `ikeda-monolith` (fuente única de verdad externa).
- [.agent/rules/architecture-and-domain.md](file:///a:/IkedaDev/anami/anami-backend/.agent/rules/architecture-and-domain.md) — Invariantes stateless, reglas de negocio de Anami, orquestación, disponibilidad y reportes.
- [.agent/rules/security-and-ikeda-integration.md](file:///a:/IkedaDev/anami/anami-backend/.agent/rules/security-and-ikeda-integration.md) — Separación de credenciales P0, cliente HTTP, rate limiting y sanitización de logs.
- [.agent/rules/testing-and-devops.md](file:///a:/IkedaDev/anami/anami-backend/.agent/rules/testing-and-devops.md) — Testing stateless, `pnpm`, Docker multi-stage y flujo GitOps.
- [.agent/workflows/validate.md](file:///a:/IkedaDev/anami/anami-backend/.agent/workflows/validate.md) — Workflow `/validate` obligatorio antes de cerrar cualquier cambio.


- **Sincronización obligatoria de contrato:** Cada vez que agregues, modifiques o elimines un endpoint, query param, payload, DTO de respuesta o código de error, **DEBE quedar actualizado en el mismo cambio** tanto el schema OpenAPI/Swagger (`@hono/zod-openapi`) como **`docs/anami-backend-contract.md`** (fuente de verdad para `anami-app-agenda`).