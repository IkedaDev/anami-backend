# Arquitectura y Dominio — `anami-backend`

## 1. Invariantes Stateless y Tipado

- **100% Stateless:** Prohibido reintroducir Prisma, `DATABASE_URL` o cualquier base de datos local. Toda persistencia vive en `ikeda-monolith`.
- **Cero `any`:** Mantener tipado estricto TypeScript (`strict: true`). Usar `AppEnv` (`src/core/types.ts`) para el contexto de Hono y DTOs tipados en `src/infrastructure/ikeda/ikeda.types.ts`.
- **Validación y Envelopes:**
  - Todo input se valida con `@hono/zod-openapi`. Errores de validación UUID retornan `422`; otros errores de esquema retornan `400` (`defaultHook` en `src/routes/v1.ts`).
  - Toda respuesta usa `ApiResponse.success`, `ApiResponse.successPaginated` o `ApiResponse.error` (`src/core/api-response.ts`).
  - Los errores de dominio (`HTTPException`) y de plataforma (`IkedaApiError`) fluyen al handler central `onError` (`v1.ts` y `server.ts`).
  - La paginación de `ikeda-monolith` (`pagination.{total_items, page, limit, total_pages, has_next_page, has_prev_page}`) se mapea siempre a `meta.{total, page, limit, totalPages, hasNextPage, hasPreviousPage}`.

---

## 2. Reglas de Negocio Vigentes de Anami

### 2.1 Determinación de `locationType` y Pricing (`src/modules/appointments/pricing.ts`)
- **Fuente única de precios y duración:** Todos los servicios (`PARTICULAR`, `STUDIO` y `HOTEL`) se validan y valorizan en servidor vía `POST /catalog/v1/items/batch`. Nunca confiar en precios enviados por el cliente ni hardcodear tarifas.
- **`serviceIds` obligatorio:** Toda cita (`POST /v1/appointments`, `POST /v1/public/appointments` y `PATCH /v1/appointments/:id` si se envía) requiere al menos 1 UUID válido y activo en `catalog-api` (`400` si algún servicio no existe o está inactivo).
- **Detección automática de `HOTEL`:**
  - `IKEDA_HOTEL_SERVICE_IDS` (array de UUIDs parseado desde CSV en `src/config/env.ts`) define los servicios de hotel en `catalog-api`.
  - Si **al menos uno** de los `serviceIds` de la cita está en `IKEDA_HOTEL_SERVICE_IDS`, el BFF asigna automáticamente `locationType = "HOTEL"` (sobrescribiendo cualquier `locationType` enviado en el body).
  - Si ningún servicio es de hotel: `locationType` es `"STUDIO"` si el cliente lo solicitó explícitamente, o `"PARTICULAR"` por defecto.
- **Fórmulas exactas:**
  - `totalPrice = sum(item.base_price)`
  - `durationMinutes = sum(item.duration_minutes ?? 50)`
  - `hotelItemsTotal = sum(item.base_price)` únicamente para ítems cuyo `id` pertenece a `IKEDA_HOTEL_SERVICE_IDS`
  - `hotelShare = Math.round(hotelItemsTotal * 0.4)` (`HOTEL_COMMISSION_RATE = 0.4`)
  - `anamiShare = totalPrice - hotelShare`
  - Para citas sin ítems de hotel (`PARTICULAR` / `STUDIO`): `hotelShare = 0` y `anamiShare = totalPrice` (100% Anami).
- **Persistencia en `bookings.metadata`:**
  ```json
  {
    "location_type": "PARTICULAR | HOTEL | STUDIO",
    "anami_share": 12000,
    "hotel_share": 8000
  }
  ```

### 2.2 Orquestación Atómica y Compensación (`src/modules/appointments/appointments.service.ts`)
1. **Cliente:** En rutas privadas (`POST /v1/appointments`), consulta `GET /crm/v1/clients/{clientId}`. En rutas públicas (`POST /v1/public/appointments`), busca en `POST /crm/v1/clients/search` por `tax_id` (RUT) y/o `email` para reutilizarlo; si no existe, lo crea vía `POST /crm/v1/clients` con tag `["web-booking"]`.
2. **Catálogo:** Valida ítems activos vía `POST /catalog/v1/items/batch` y ejecuta `calculateAppointmentPricing`.
3. **Reserva de horario (`events-api`):** Crea evento en `POST /events/v1/events` sobre `IKEDA_DEFAULT_CALENDAR_ID` (`timezone: "America/Santiago"`, `status: "CONFIRMED"`, `Idempotency-Key: evt-<key>`). Si `events-api` responde `409`, traduce a `409` con `"El horario seleccionado ya está ocupado."`.
4. **Creación de reserva (`bookings-api`):** Crea booking vía `POST /bookings/v1/bookings` con `event_id`, `calendar_id`, `currency: "CLP"`, `status: "SCHEDULED"`, `Idempotency-Key`, `items` y `metadata`.
5. **Compensación obligatoria:** Si `POST /bookings/v1/bookings` falla por cualquier motivo después de creado el evento, ejecuta inmediatamente `DELETE /events/v1/events/{createdEventId}` para no dejar bloques fantasma y luego relanza el error original.
6. **Actualización (`PATCH /v1/appointments/:id`):** Recalcula precios/shares desde `catalog-api`, actualiza el evento en `events-api` si cambia el rango horario (traduciendo `409`), actualiza detalles vía `PATCH /bookings/v1/bookings/{id}` y, si cambia `status`, llama a `PATCH /bookings/v1/bookings/{id}/status` (si pasa a `CANCELLED`, elimina el evento asociado).
7. **Cancelación (`DELETE /v1/appointments/:id`):** Obtiene el booking, transiciona a `CANCELLED` vía `PATCH /bookings/v1/bookings/{id}/status` y elimina el evento asociado vía `DELETE /events/v1/events/{event_id}` (ignorando `404`).

### 2.3 Disponibilidad (`GET /v1/appointments/availability`)
- Horario fijo `08:00`–`23:00` (`America/Santiago`), pasos de `10` minutos (`durationMinutes` por defecto `40`, rango `10..480`).
- Consulta `GET /events/v1/events` sobre `IKEDA_DEFAULT_CALENDAR_ID` ampliando la ventana UTC en `±4h` para cubrir desfases de zona horaria.
- Ignora eventos `CANCELLED`, descarta slots en el pasado cuando no viene `excludeId` y descarta slots que terminen después de las `23:00` o se solapen (`slotStart < busyEnd && slotEnd > busyStart`).
- **Resolución de `excludeId`:** `excludeId` es un `booking.id` (UUID). Cuando está presente, exige `Authorization: Bearer <jwt>` (`401` si falta), consulta `GET /bookings/v1/bookings/{excludeId}` para resolver `booking.event_id` y excluye ese evento específico del cálculo de colisiones.

### 2.4 Reportes Financieros (`GET /v1/reports/financial`)
- Consulta `POST /bookings/v1/bookings/search` con `Criteria` (`starts_at` entre `from` y `to`; `status != CANCELLED` salvo que se pase `status`; filtro opcional `metadata.location_type`).
- Recorre **todas** las páginas con `limit: 100` mientras `pagination.has_next_page` sea `true`, con tope de seguridad `MAX_REPORT_PAGES = 50` (marca `truncated: true` si se alcanza).
- Agrega `totalAppointments`, `totalPrice`, `anamiShare`, `hotelShare` y desglose `byLocationType.{PARTICULAR, HOTEL, STUDIO}`.

---

## 3. Compatibilidad de Contratos (App Mobile y `AnamiCalendar`)

- **Auth:** `POST /v1/auth/login` inyecta `IKEDA_TENANT_SLUG` si el cliente no envía `tenantSlug` y devuelve `{ token, refreshToken, expiresIn, user: { id, email, fullName, role, roles } }`. `POST /v1/auth/refresh` y su alias `POST /v1/auth/renew`, así como `POST /v1/auth/logout`, aceptan `{ refreshToken }` o `{ refresh_token }`.
- **Clients:** Mapea `tax_id ↔ rut`, `full_name ↔ fullName`, `created_at ↔ createdAt`.
- **Services:** `GET /v1/services` devuelve `{ id, name, description, basePrice, durationMin, isActive }` (`base_price ↔ basePrice`, `duration_minutes ↔ durationMin`).
- **Appointments:** `GET /v1/appointments` hidrata `client.fullName` con 1 sola llamada batch (`POST /crm/v1/clients/search` con `operator: "in"`) para evitar N+1, y expone `items: [{ serviceId, service: { name }, priceAtTime }]`.

- **Sincronización obligatoria de contrato:** Cada vez que agregues, modifiques o elimines un endpoint, query param, payload, DTO de respuesta o código de error, **DEBE quedar actualizado en el mismo cambio** tanto el schema OpenAPI/Swagger (`@hono/zod-openapi`) como **`docs/anami-backend-contract.md`** (fuente de verdad para `anami-app-agenda`).