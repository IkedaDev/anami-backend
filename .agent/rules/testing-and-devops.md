# Testing Stateless, Tooling y DevOps — `anami-backend`

## 1. Arquitectura de Testing Stateless (`tests/`)

Los tests corren con **Vitest** (`vitest.config.ts`) sin base de datos ni servicios externos, mockeando `globalThis.fetch` contra respuestas fieles a `.agent/rules/ikeda-api-contract.md`.

- **Helper central:** `tests/helpers/mock-ikeda.ts`
  - `applyTestEnv()`: inyecta `TEST_ENV` y limpia el caché de `src/config/env.ts` (`resetEnvCache()`).
  - `installFetchMock(handler)`: intercepta `fetch`, registra cada llamada (`method`, `url`, `path`, `headers`, `body`) y permite responder con `ikedaOk`, `ikedaPaginated` o `ikedaError`.
  - Siempre ejecutar `vi.unstubAllGlobals()` en `afterEach`.
- **Suites actuales:**
  - `tests/pricing.test.ts` — Reglas puras de `PARTICULAR`, `STUDIO`, detección automática `HOTEL` (`IKEDA_HOTEL_SERVICE_IDS`) y reparto 40%/60%.
  - `tests/auth.test.ts` — Login con inyección de `IKEDA_TENANT_SLUG`, `/auth/renew`, `/auth/logout` y propagación de `401`.
  - `tests/appointments.test.ts` — Orquestación privada y pública (reutilización/creación en CRM), detección automática de `HOTEL`, `409 Conflict`, **compensación `DELETE /events/v1/events/{id}`**, cancelación y resolución de `excludeId` en disponibilidad.
  - `tests/reports.test.ts` — Paginación completa (`has_next_page`) y agregación por `locationType`.
  - `tests/security.test.ts` — Rechazo `401` sin JWT, cero `X-Api-Key` en rutas privadas, `X-Api-Key` exclusivo en rutas públicas, validación UUID `422` y propagación de `X-Request-Id`.
- **Cobertura obligatoria en cada cambio:** Todo nuevo endpoint o cambio de regla debe incluir tests para: caso feliz, lógica de pricing/negocio afectada, validación UUID (`422`), errores de `ikeda-monolith` (`401`/`409`), aislamiento de credenciales y compensación si orquesta múltiples servicios.

## 2. Tooling (`pnpm`) y Documentación OpenAPI

- **Package manager:** `pnpm` (`packageManager: "pnpm@11.1.3"`). Prohibido mezclar `yarn.lock` o `package-lock.json`.
- `pnpm-workspace.yaml` autoriza `allowBuilds: { esbuild: true }` (requerido por `tsx` y `vitest` en `pnpm` v11).
- Mantener actualizados los esquemas `@hono/zod-openapi` en cada `*.routes.ts` para que `GET /doc` y `GET /reference` (Swagger UI vía `@hono/swagger-ui`) reflejen el contrato real.

## 3. Docker y Flujo GitOps

- **`Dockerfile` (multi-stage, sin Prisma):**
  - `builder` (`node:20-slim`): habilita `corepack` con `pnpm@11.1.3`, copia `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, ejecuta `pnpm install --frozen-lockfile`, `pnpm build` y `pnpm prune --prod`.
  - `runner` (`node:20-slim`): instala `tzdata` (`TZ="America/Santiago"`), copia `package.json`, `node_modules` y `dist`, expone `3000` y arranca con `./node_modules/.bin/tsx dist/index.js`.
- **GitHub Actions (`.github/workflows/deploy.yml`):**
  - **Triggers:** push a `main` y `develop`.
  - **Plataforma:** `linux/arm64` vía QEMU + Docker Buildx.
  - **Tags publicados en Docker Hub (`ikedaharket/anami-backend`):**
    - Rama `main` (Prod): `latest`, `prod-<short_sha>` (7 chars) y `<github.sha>`.
    - Rama `develop` (QA): `qa` y `qa-<short_sha>` (7 chars).
  - **Secrets requeridos en el repositorio:** `DOCKER_USER` y `DOCKER_TOKEN`.
  - **Variables de entorno en runtime (Kubernetes / `docker-compose.yml`):** `IKEDA_API_URL`, `IKEDA_TENANT_SLUG`, `IKEDA_PUBLIC_API_KEY`, `IKEDA_DEFAULT_CALENDAR_ID`, `IKEDA_HOTEL_SERVICE_IDS` y opcionales (`IKEDA_TIMEOUT_MS`, `CORS_ALLOWED_ORIGINS`, `LOGGER_*`).
