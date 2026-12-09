import type {
  ApiSuccess,
  FieldErrors,
  InstructorAttendanceSummaryDto,
  PaginationMeta,
} from "./api";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly requestId: string | null,
    public readonly fields: FieldErrors = {},
    public readonly code = "REQUEST_FAILED",
    public readonly retryAfterSeconds: number | null = null,
    public readonly serverMessage: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function apiFailure(value: unknown): { code: string; fields: FieldErrors; message: string | null } {
  const fields: FieldErrors = {};
  if (!isRecord(value) || !isRecord(value.error)) return { code: "REQUEST_FAILED", fields, message: null };
  const code = typeof value.error.code === "string" ? value.error.code : "REQUEST_FAILED";
  const message = typeof value.error.message === "string" && value.error.message.length <= 500
    ? value.error.message
    : null;
  if (isRecord(value.error.fields)) {
    for (const [key, message] of Object.entries(value.error.fields)) {
      if (typeof message === "string") fields[key] = message;
    }
  }
  return { code, fields, message };
}

function paginationMeta(value: unknown): PaginationMeta | null {
  if (!isRecord(value)) return null;
  const { page, pageSize, total, totalPages } = value;
  if (
    typeof page !== "number" || !Number.isInteger(page) || page < 1 ||
    typeof pageSize !== "number" || !Number.isInteger(pageSize) || pageSize < 1 ||
    typeof total !== "number" || !Number.isInteger(total) || total < 0 ||
    typeof totalPages !== "number" || !Number.isInteger(totalPages) || totalPages < 0
  ) {
    return null;
  }
  return { page, pageSize, total, totalPages };
}

function instructorAttendanceSummaryMeta(value: unknown): InstructorAttendanceSummaryDto | null {
  if (!isRecord(value)) return null;
  const { totalInterns, todayTimeIn, todayTimeOut, onDutyNow } = value;
  if (
    typeof totalInterns !== "number" || !Number.isInteger(totalInterns) || totalInterns < 0 ||
    typeof todayTimeIn !== "number" || !Number.isInteger(todayTimeIn) || todayTimeIn < 0 ||
    typeof todayTimeOut !== "number" || !Number.isInteger(todayTimeOut) || todayTimeOut < 0 ||
    typeof onDutyNow !== "number" || !Number.isInteger(onDutyNow) || onDutyNow < 0
  ) {
    return null;
  }
  return { totalInterns, todayTimeIn, todayTimeOut, onDutyNow };
}

function selectedDateMeta(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const messages: Record<number, string> = {
  400: "Please check your information and try again.",
  401: "Please sign in to continue.",
  403: "You do not have permission to do that.",
  404: "The requested resource was not found.",
  409: "This request conflicts with the current information.",
  422: "Please check your information and try again.",
  429: "Too many requests. Please try again later.",
};

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; headers?: HeadersInit; signal?: AbortSignal } = {},
): Promise<ApiSuccess<T>> {
  const origin = typeof window === "undefined" ? null : window.location.origin;
  if (!origin) throw new Error("API requests are available only in the browser.");
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith("/api/v1/")) {
    throw new Error("API requests must use a same-origin /api/v1/ URL.");
  }
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers.set("X-Tracktern-Request", "1");
  if (options.body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(url, {
      method, headers, credentials: "same-origin", redirect: "error", signal: options.signal,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError("Unable to connect. Check your connection and try again.", 0, null);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError("The server returned an unexpected response. Please try again.", response.status, response.headers.get("x-request-id"));
  }
  const id = isRecord(body) && typeof body.requestId === "string" ? body.requestId : response.headers.get("x-request-id");
  if (response.ok && isRecord(body) && body.success === true && "data" in body && id) {
    let meta: ApiSuccess<T>["meta"];
    if (body.meta !== undefined) {
      if (!isRecord(body.meta)) {
        throw new ApiError("The server returned an unexpected response. Please try again.", response.status, id, {}, "INVALID_RESPONSE");
      }
      const parsedMeta: NonNullable<ApiSuccess<T>["meta"]> = {};
      if (body.meta.pagination !== undefined) {
        const pagination = paginationMeta(body.meta.pagination);
        if (!pagination) {
          throw new ApiError("The server returned an unexpected response. Please try again.", response.status, id, {}, "INVALID_RESPONSE");
        }
        parsedMeta.pagination = pagination;
      }
      if (body.meta.summary !== undefined) {
        const summary = instructorAttendanceSummaryMeta(body.meta.summary);
        if (!summary) {
          throw new ApiError("The server returned an unexpected response. Please try again.", response.status, id, {}, "INVALID_RESPONSE");
        }
        parsedMeta.summary = summary;
      }
      if (body.meta.selectedDate !== undefined) {
        const selectedDate = body.meta.selectedDate;
        if (!selectedDateMeta(selectedDate)) {
          throw new ApiError("The server returned an unexpected response. Please try again.", response.status, id, {}, "INVALID_RESPONSE");
        }
        parsedMeta.selectedDate = selectedDate;
      }
      if (Object.keys(parsedMeta).length > 0) meta = parsedMeta;
    }
    return { success: true, data: body.data as T, requestId: id, ...(meta ? { meta } : {}) };
  }

  const { code, fields, message: serverMessage } = apiFailure(body);
  const retryHeader = response.headers.get("retry-after");
  const retryAfterSeconds = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : null;
  throw new ApiError(
    messages[response.status] ?? "Something went wrong. Please try again.",
    response.status,
    id,
    fields,
    code,
    retryAfterSeconds,
    serverMessage,
  );
}
