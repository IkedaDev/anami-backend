export interface IkedaApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  timestamp: string;
}

export interface IkedaPaginationInfo {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next_page: boolean;
  has_prev_page: boolean;
}

export interface IkedaPaginatedResponse<T> {
  success: boolean;
  message?: string;
  data: T[];
  pagination: IkedaPaginationInfo;
  timestamp: string;
}

export interface IkedaValidationIssue {
  field: string;
  message: string;
  code: string;
}

export type IkedaFilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  | "startsWith"
  | "endsWith"
  | "in"
  | "notIn"
  | "isNull"
  | "isNotNull";

export interface IkedaFilterCondition {
  field: string;
  operator: IkedaFilterOperator;
  value?: unknown;
}

export type IkedaFilterGroup =
  | { and: IkedaFilterNode[] }
  | { or: IkedaFilterNode[] };

export type IkedaFilterNode = IkedaFilterCondition | IkedaFilterGroup;

export interface IkedaOrderBy {
  field: string;
  direction: "asc" | "desc";
}

export interface IkedaCriteria {
  filter?: IkedaFilterGroup;
  orderBy?: IkedaOrderBy[];
  pagination?: {
    page?: number;
    limit?: number;
  };
}

// --- Identity API ---

export interface IkedaAuthUser {
  id: string;
  tenant_id: string;
  email: string;
  full_name: string;
  roles: string[];
  must_change_password: boolean;
}

export interface IkedaAuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  refresh_expires_in: number;
  user: IkedaAuthUser;
}

export interface IkedaLoginCommand {
  email: string;
  password: string;
  tenant_slug?: string;
}

export interface IkedaRefreshCommand {
  refresh_token: string;
}

export interface IkedaLogoutCommand {
  refresh_token: string;
}

// --- CRM API ---

export interface IkedaClient {
  id: string;
  tenant_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  tax_id: string | null;
  address: string | null;
  notes: string | null;
  external_user_id: string | null;
  is_active: boolean;
  tags: string[];
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface IkedaCreateClientCommand {
  full_name: string;
  email?: string;
  phone?: string;
  tax_id?: string;
  address?: string;
  notes?: string;
  is_active?: boolean;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export interface IkedaUpdateClientCommand {
  full_name?: string;
  email?: string;
  phone?: string;
  tax_id?: string;
  address?: string;
  notes?: string;
  is_active?: boolean;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export type IkedaClientTagTone = "blue" | "green" | "amber" | "red" | "gray";

export interface IkedaClientTag {
  id: string;
  tenant_id: string;
  name: string;
  tone: IkedaClientTagTone;
  created_at: string;
  updated_at: string;
}

// --- Catalog API ---

export interface IkedaCatalogItemVariant {
  id: string;
  name: string;
  sku: string | null;
  price_override: number | null;
  duration_override: number | null;
  is_active: boolean;
}

export interface IkedaCatalogItem {
  id: string;
  tenant_id: string;
  category_id: string | null;
  sku: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  gallery_urls: string[];
  base_price: number;
  currency: string;
  tax_rate_bps: number;
  tax_included: boolean;
  item_type: "SERVICE" | "PRODUCT" | "BUNDLE";
  duration_minutes?: number;
  buffer_minutes?: number;
  is_active: boolean;
  metadata: Record<string, unknown>;
  variants: IkedaCatalogItemVariant[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

// --- Events API ---

export interface IkedaWorkingHoursBlock {
  start: string;
  end: string;
}

export type IkedaWorkingHoursValue =
  | Record<string, IkedaWorkingHoursBlock | IkedaWorkingHoursBlock[] | null>
  | null;

export interface IkedaCalendar {
  id: string;
  tenant_id: string;
  name: string;
  timezone: string;
  allow_overlaps: boolean;
  working_hours: IkedaWorkingHoursValue;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type IkedaEventStatus = "CONFIRMED" | "TENTATIVE" | "CANCELLED";

export interface IkedaTimeRange {
  starts_at: string;
  ends_at: string;
}

export interface IkedaCreateEventCommand {
  calendar_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  description?: string;
  timezone?: string;
  status?: IkedaEventStatus;
  external_resource_id?: string;
  metadata?: Record<string, unknown>;
}

export interface IkedaUpdateEventCommand {
  title?: string;
  description?: string;
  starts_at?: string;
  ends_at?: string;
  status?: IkedaEventStatus;
  metadata?: Record<string, unknown>;
}

export interface IkedaEvent {
  id: string;
  tenant_id: string;
  calendar_id: string;
  title: string;
  description: string | null;
  time_range: IkedaTimeRange;
  timezone: string;
  rrule: string | null;
  status: IkedaEventStatus;
  external_resource_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface IkedaEventInstance {
  event_id: string;
  calendar_id: string;
  title: string;
  time_range: IkedaTimeRange;
  status: IkedaEventStatus;
  is_recurring: boolean;
  is_exception: boolean;
}

// --- Bookings API ---

export type IkedaBookingStatus =
  | "PENDING"
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

export interface IkedaBookingItemInput {
  catalog_item_id: string;
  name_snapshot: string;
  unit_price_snapshot: number;
  variant_id?: string;
  sku_snapshot?: string;
  quantity?: number;
  tax_rate_bps?: number;
  tax_included?: boolean;
  duration_minutes_snapshot?: number;
  buffer_minutes_snapshot?: number;
  metadata?: Record<string, unknown>;
}

export interface IkedaBookingItem {
  id: string;
  catalog_item_id: string;
  variant_id: string | null;
  sku_snapshot: string | null;
  name_snapshot: string;
  quantity: number;
  unit_price_snapshot: number;
  line_total?: number;
  duration_minutes_snapshot: number;
  buffer_minutes_snapshot: number;
  metadata: Record<string, unknown>;
}

export interface IkedaBooking {
  id: string;
  tenant_id: string;
  booking_code: string;
  client_id: string;
  calendar_id: string | null;
  event_id: string | null;
  starts_at: string;
  ends_at: string;
  timezone: string;
  status: IkedaBookingStatus;
  subtotal: number;
  tax_total: number;
  total_price: number;
  total_duration_minutes: number;
  currency: string;
  notes: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  metadata: Record<string, unknown>;
  created_by: string | null;
  updated_by: string | null;
  items: IkedaBookingItem[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface IkedaCreateBookingCommand {
  client_id: string;
  starts_at: string;
  ends_at: string;
  items: IkedaBookingItemInput[];
  calendar_id?: string;
  event_id?: string;
  timezone?: string;
  status?: "PENDING" | "SCHEDULED";
  currency?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export interface IkedaUpdateBookingCommand {
  calendar_id?: string;
  event_id?: string;
  starts_at?: string;
  ends_at?: string;
  timezone?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
  items?: IkedaBookingItemInput[];
}

export interface IkedaUpdateBookingStatusCommand {
  status: IkedaBookingStatus;
  cancellation_reason?: string;
  metadata?: Record<string, unknown>;
}

export interface IkedaHealthData {
  status: string;
  service: string;
  version: string;
  modules?: string[];
}
