import type { ContentfulStatusCode } from "hono/utils/http-status";

export function toContentfulStatus(status: number): ContentfulStatusCode {
  if (status >= 200 && status <= 599 && status !== 204 && status !== 304) {
    return status as ContentfulStatusCode;
  }
  return 500;
}

export class IkedaApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly details: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    message: string,
    details: unknown = null,
    requestId?: string
  ) {
    super(message);
    this.name = "IkedaApiError";
    this.status = toContentfulStatus(status);
    this.details = details;
    this.requestId = requestId;
  }
}
