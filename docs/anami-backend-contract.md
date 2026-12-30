# Anami Backend BFF — Contrato API para App Mobile

> Fuente única de verdad verificada contra `anami-backend` (v2.0 stateless sobre `ikeda-monolith`).

## 1. Entornos y Base URL

- **Prefijo obligatorio:** `/v1`
- **Local:** `http://localhost:3000/v1` (`PORT` default `3000`)
- **QA:** `https://api-qa.temucomasajes.cl/v1`
- **Prod:** `https://api.temucomasajes.cl/v1`
- **Healthcheck (público):** `GET /v1/health` → `{ status: "UP", uptime: number, system: string }`
- **Docs OpenAPI / Swagger:** `GET /doc` y `GET /reference`

## 2. Convenciones Globales y Errores

### Envoltorio JSON (`ApiResponse<T>`)
```ts
// Éxito estándar
{ success: true, message: string, data: T, timestamp: string }

// Éxito paginado (GET /v1/appointments)
{
  success: true,
  message: string,
  data: T[],
  meta: {
    total: number, page: number, limit: number,
    totalPages: number, hasNextPage: boolean, hasPreviousPage: boolean
  },
  timestamp: string
}

// Error
{ success: false, message: string, data: unknown | null, timestamp: string }
// En errores de validación Zod (400 / 422), `data` es:
// Array<{ field: string, message: string, code: string }>
// En 429 (rate limit), responde: { success: false, message: string }
```

### Headers e Identificadores
- **IDs:** Todos los IDs (`id`, `clientId`, `serviceIds[]`, `excludeId`, `eventId`) deben ser **UUID** (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`, p. ej. UUID v4).
- **Auth privada:** `Authorization: Bearer <jwt>` obligatorio en toda ruta privada y en `GET /v1/appointments/availability` cuando se envía `excludeId`.
- **JSON:** `Content-Type: application/json` en `POST` y `PATCH`.
- **Opcionales:** `Idempotency-Key` (recomendado en `POST /v1/appointments` para reintentos seguros) y `X-Request-Id` (trazabilidad, devuelto en response header).

### Códigos HTTP a manejar
| HTTP | Causa | Acción esperada en Mobile |
| :--- | :--- | :--- |
| `400` | Error de validación Zod (campos/formatos no-UUID), `serviceIds` vacío o servicios inactivos/inválidos | Mostrar error de formulario / mensaje de `message` |
| `401` | Sin `Bearer`, JWT malformado/expirado, credenciales inválidas o `excludeId` sin token | En rutas protegidas: ejecutar refresh → reintentar una vez; si falla, cerrar sesión |
| `403` | Permisos insuficientes (RBAC upstream) | Mostrar acceso denegado |
| `404` | Recurso no encontrado (cliente o cita) | Refrescar listado / volver atrás |
| `409` | Horario ocupado (`"El horario seleccionado ya está ocupado."`) o cita en estado terminal | Recargar disponibilidad / estado de cita y avisar al usuario |
| `422` | UUID inválido en path, query o body | Bug de cliente o dato legado (CUID); no reintentar |
| `429` | Rate limit (`100 req/min` general; `5 req/15 min` en auth login/refresh/renew) | Backoff y evitar loops de refresh |

## 3. Autenticación y Sesión

> **Importante:** No existe `GET /v1/auth/me`. Los datos del usuario llegan en `login` y `refresh`/`renew`.

### DTO de Respuesta (`AuthResponseDTO`)
```ts
{
  token: string,         // JWT access token (enviar en Authorization: Bearer <token>)
  refreshToken: string,  // Refresh token opaco/JWT para renovación y logout
  expiresIn: number,     // TTL del access token en segundos
  user: {
    id: string,          // UUID
    email: string,
    fullName: string,
    role: string,        // roles[0] ?? "USER"
    roles: string[]
  }
}
```

### Endpoints Auth (públicos, sin `Bearer`)
- **`POST /v1/auth/login`** *(rate limit: 5 req / 15 min por IP)*
  - Body: `{ email: string (req, email), password: string (req, min 6), tenantSlug?: string }` *(si se omite `tenantSlug`, el BFF usa el tenant por defecto)*.
  - `200`: `data: AuthResponseDTO` | `401`: credenciales inválidas.
- **`POST /v1/auth/refresh`** y alias **`POST /v1/auth/renew`** *(rate limit: 5 req / 15 min por IP)*
  - Body: `{ refreshToken: string }` *(también acepta `refresh_token: string`)*.
  - `200`: `data: AuthResponseDTO` (nuevo par `token` + `refreshToken`) | `401`: refresh inválido/expirado.
- **`POST /v1/auth/logout`** *(idempotente)*
  - Body: `{ refreshToken: string }` *(también acepta `refresh_token: string`)*.
  - `200`: `data: null`.

### Flujo ante expiración de Access Token
1. Ante `401` en cualquier endpoint privado (excluyendo `/auth/*`), ejecutar **un único** `POST /v1/auth/refresh` (usar mutex/cola para no disparar múltiples refresh concurrentes ni agotar el límite de 5/15 min).
2. Persistir el nuevo `token`, `refreshToken`, `expiresIn` y `user`.
3. Reintentar el request original una sola vez con el nuevo `Bearer`.
4. Si el refresh devuelve `401`, limpiar credenciales locales y navegar a Login.

## 4. Endpoints Consumidos por App Mobile

### 4.1 Servicios (`/v1/services`) — Lectura pública (no exige `Bearer`)
- **`GET /v1/services`**
  - Query: ninguno. Devuelve hasta 100 servicios activos (`item_type = SERVICE`) ordenados por `name asc` (sin `meta`).
  - `200`: `data: ServiceResponseDTO[]`
  ```ts
  {
    id: string,                 // UUID
    name: string,
    description: string | null,
    basePrice: number,          // CLP
    durationMin: number,        // minutos (fallback 50 si null upstream)
    isActive: boolean
  }
  ```
  - **Notas:** No expone flag de elegibilidad de hotel (la detección es server-side). No existen rutas `POST`/`PATCH`/`DELETE` de servicios en el BFF.

### 4.2 Clientes (`/v1/clients`) — Privadas (`Bearer` obligatorio)
```ts
// ClientResponseDTO
{
  id: string,              // UUID
  fullName: string,
  email: string | null,
  phone: string | null,
  address: string | null,
  rut: string | null,
  notes: string | null,
  tags: string[],          // default []
  createdAt: string        // ISO 8601
}

// ClientTagDTO
{
  id: string,              // UUID
  name: string,            // 1..40 chars
  tone: "blue" | "green" | "amber" | "red" | "gray",
  createdAt: string,       // ISO 8601
  updatedAt: string        // ISO 8601
}
```
- **`GET /v1/clients`**
  - Query: `q?: string` (busca por `fullName`, `rut` o `email`), `tag?: string` (filtra por etiqueta exacta en `tags`; límite interno 100, orden `fullName asc`, sin `meta`).
  - `200`: `data: ClientResponseDTO[]`.
- **`GET /v1/clients/tags`**
  - Catálogo de etiquetas configuradas para el tenant autenticado (`GET /crm/v1/tags` con `Bearer`).
  - `200`: `data: ClientTagDTO[]` | `401`.
- **`GET /v1/clients/:id`** (`id`: UUID)
  - `200`: `data: ClientResponseDTO` | `404` | `422`.
- **`POST /v1/clients`**
  - Body:
    - Obligatorio: `fullName: string` (min 2)
    - Opcionales: `email?: string` (email; `""` se ignora), `phone?: string`, `address?: string`, `rut?: string` (`""` se ignora), `notes?: string`, `tags?: string[]` (máx 30, cada tag 1..40 chars)
  - `201`: `data: ClientResponseDTO` | `400`.
- **`PATCH /v1/clients/:id`** (`id`: UUID)
  - Body: todos los campos de `POST /v1/clients` son opcionales.
  - `200`: `data: ClientResponseDTO` | `400` | `404` | `422`.
- **Nota:** No existe `DELETE /v1/clients/:id` ni campo `isActive`.

### 4.3 Citas y Disponibilidad (`/v1/appointments`)

#### Enums y Reglas de Negocio
- `status`: `"PENDING" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW"`
- `locationType`: `"PARTICULAR" | "HOTEL" | "STUDIO"`
- **Regla de Hotel y Reparto (calculado 100% en servidor):**
  - Precios y duraciones provienen siempre del catálogo (`basePrice`, `durationMin`); el cliente nunca envía precios.
  - Si **al menos uno** de los `serviceIds` pertenece a `IKEDA_HOTEL_SERVICE_IDS` (configurado en servidor), el BFF asigna automáticamente `locationType = "HOTEL"` (sobreescribiendo lo enviado).
  - Si ningún servicio es de hotel: usa `"STUDIO"` solo si se envió `locationType: "STUDIO"`; en cualquier otro caso asigna `"PARTICULAR"` (enviar `"HOTEL"` sin servicio de hotel resulta en `"PARTICULAR"`).
  - Reparto: `hotelShare = Math.round(suma(basePrice de servicios de hotel) * 0.4)` (40% hotel / 60% Anami sobre ítems de hotel); `anamiShare = totalPrice - hotelShare`. Para `PARTICULAR` / `STUDIO`: `hotelShare = 0`, `anamiShare = totalPrice`.

#### DTO de Cita (`AppointmentResponseDTO`)
```ts
{
  id: string,                  // UUID (booking id)
  bookingCode?: string,
  eventId?: string | null,     // UUID del evento en calendario
  startsAt: string,            // ISO 8601 UTC
  endsAt: string,              // ISO 8601 UTC
  durationMinutes: number,
  status: AppointmentStatus,
  locationType: LocationType,
  totalPrice: number,          // CLP
  anamiShare: number,          // CLP
  hotelShare: number,          // CLP
  notes?: string | null,
  client: { id?: string, fullName: string },
  items: Array<{
    serviceId?: string,        // UUID
    service: { name: string },
    priceAtTime: number        // CLP
  }>
}
```

#### Endpoints
- **`GET /v1/appointments`** *(Privada `Bearer`, paginada)*
  - Query: `page?: number` (min 1, default `1`), `limit?: number` (1..100, default `10`), `from?: string` (ISO datetime), `to?: string` (ISO datetime).
  - Excluye `CANCELLED` por defecto; ordena por `startsAt desc`.
  - `200`: paginada (`data: AppointmentResponseDTO[]`, `meta`).
  - **Nota:** No existe `GET /v1/appointments/:id`. Usar el DTO del listado, creación o actualización.
- **`GET /v1/appointments/availability`** *(Híbrida: `Bearer` **obligatorio** si se envía `excludeId`; requerido para que `includePast=true` surta efecto)*
  - Query:
    - Obligatorio: `date: string` (`YYYY-MM-DD`)
    - Opcionales: `durationMinutes?: number` (int 10..480, default `40`), `excludeId?: string` (UUID de la cita a ignorar al reprogramar), `includePast?: "true" | "false"` (default `"false"`; si es `"true"` con `Authorization: Bearer <jwt>`, incluye horarios y días pasados sin filtrar por la hora actual, manteniendo el descuento de citas/eventos bloqueantes)
  - Slots cada 10 min entre `08:00` y `23:00` (`"HH:mm"`). Sin `includePast=true` con `Bearer` (ni `excludeId`), se filtran slots pasados.
  - `200`: `data: { date: string, availableSlots: string[] }` | `401` (si `excludeId` sin `Bearer`) | `422`.
- **`POST /v1/appointments`** *(Privada `Bearer`, soporta `Idempotency-Key`)*
  - Body:
    - Obligatorios: `clientId: uuid`, `startsAt: string` (ISO datetime), `serviceIds: uuid[]` (min 1)
    - Opcionales: `locationType?: LocationType`, `notes?: string` (max 1000)
  - Permite registrar citas en fechas/horas pasadas (solo valida payload y rechaza solapamientos `409`). Crea en estado `SCHEDULED`, reserva evento en calendario y compensa automáticamente si falla la reserva.
  - `201`: `data: AppointmentResponseDTO` | `400` | `404` | `409` (horario ocupado) | `422`.
- **`PATCH /v1/appointments/:id`** *(Privada `Bearer`, `id`: UUID)*
  - Body (todos opcionales): `{ startsAt?: ISO datetime, serviceIds?: uuid[] (min 1), locationType?: LocationType, status?: AppointmentStatus, notes?: string (max 1000) }`.
  - Si cambian detalles (`startsAt`, `serviceIds`, `locationType`, `notes`) recalcula precio/duración/reparto y actualiza evento en calendario (con rollback si falla). Si `status` cambia a `"CANCELLED"`, libera el evento en calendario.
  - `200`: `data: AppointmentResponseDTO` | `400` | `404` | `409` | `422`.
- **`DELETE /v1/appointments/:id`** *(Privada `Bearer`, `id`: UUID)*
  - Cancela la cita (`status = "CANCELLED"`) y elimina el evento en calendario.
  - `200`: `data: null` | `404` | `422`.

### 4.4 Reportes Financieros (`/v1/reports/financial`) — Privada (`Bearer` obligatorio)
- **`GET /v1/reports/financial`**
  - Query:
    - Obligatorios: `from: string` (ISO datetime), `to: string` (ISO datetime)
    - Opcionales: `locationType?: LocationType`, `status?: AppointmentStatus` *(si se omite, excluye `CANCELLED`)*
  - `200`: `data: FinancialReportDTO`
  ```ts
  {
    from: string,
    to: string,
    totalAppointments: number,
    totalPrice: number,
    anamiShare: number,
    hotelShare: number,
    byLocationType: {
      PARTICULAR: { count: number, totalPrice: number, anamiShare: number, hotelShare: number },
      HOTEL:      { count: number, totalPrice: number, anamiShare: number, hotelShare: number },
      STUDIO:     { count: number, totalPrice: number, anamiShare: number, hotelShare: number }
    },
    truncated: boolean // true si el rango supera 5.000 citas (50 páginas x 100)
  }
  ```

> **Nota (Web pública):** `apps/anami-masoterapia` consume `ikeda-monolith` directamente vía `@ikedadev/sdk` (incluyendo `/api/booking/availability` en su propio Worker SSR). Las rutas legadas `GET /v1/appointments/public-schedule` y `POST /v1/public/appointments` fueron retiradas de `anami-backend`.

## 5. Breaking Changes / Notas de Migración para App Mobile

1. **IDs `CUID` → `UUID`:** Todo `id` (`clientId`, `serviceIds`, `appointment.id`, `excludeId`) es UUID; cualquier ID no-UUID falla con `422`.
2. **Auth renovada y sin `/auth/me`:** `POST /v1/auth/login` retorna `{ token, refreshToken, expiresIn, user: { id, email, fullName, role, roles } }`. Implementar interceptor `401` → `POST /v1/auth/refresh` (con lock) y `POST /v1/auth/logout` enviando `{ refreshToken }`.
3. **Barrera `Bearer` estricta:** Todas las rutas de `/clients`, `/appointments` (GET/POST/PATCH/DELETE), `/reports/financial` y `GET /appointments/availability?excludeId=...` exigen `Authorization: Bearer <jwt>`.
4. **Endpoints retirados en BFF v2:** No existen CRUD de servicios (solo `GET /v1/services`), `DELETE /v1/clients/:id` (ni `isActive` en clientes) ni `GET /v1/appointments/:id`.
5. **Selección automática de `HOTEL`:** El modo `HOTEL` (40%/60%) se determina en servidor si `serviceIds` contiene un servicio de hotel configurado; enviar `locationType: "HOTEL"` sin servicio de hotel resulta en `"PARTICULAR"`. `GET /v1/services` no trae flag de hotel.
6. **Campos en `AppointmentResponseDTO`:** Verificar mapeo de `bookingCode`, `eventId`, `durationMinutes`, `totalPrice`, `anamiShare`, `hotelShare`, `client: { id, fullName }` e `items: [{ serviceId, service: { name }, priceAtTime }]`.
7. **Códigos `400` / `409` / `422` / `429`:** Distinguir `422` (UUID inválido) de `400` (otros errores Zod), manejar `409` en creación/reprogramación por choque horario, y respetar el rate limit de auth (`5 req / 15 min`).
