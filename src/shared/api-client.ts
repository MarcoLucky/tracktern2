import type { FieldErrors } from "./api";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly requestId: string | null,
    public readonly fields: FieldErrors = {},
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/v1/")) {
    throw new Error("API requests must use a same-origin /api/v1/ URL.");
  }
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers({ Accept: "application/json" });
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
  if (response.ok && isRecord(body) && body.success === true && "data" in body) return body.data as T;

  const fields: FieldErrors = {};
  if ((response.status === 400 || response.status === 422) && isRecord(body) && isRecord(body.error) && isRecord(body.error.fields)) {
    for (const [key, value] of Object.entries(body.error.fields)) {
      if (typeof value === "string") fields[key] = value;
    }
  }
  throw new ApiError(messages[response.status] ?? "Something went wrong. Please try again.", response.status, id, fields);
}
