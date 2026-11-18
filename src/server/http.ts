import type { ApiFailure, ApiSuccess, FieldErrors } from "@/shared/api";
import { z } from "zod";

export function success<T>(
  request: Request,
  data: T,
  status = 200,
  meta?: ApiSuccess<T>["meta"],
): Response {
  const body: ApiSuccess<T> = { success: true, data, requestId: requestId(request), ...(meta ? { meta } : {}) };
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function failure(
  requestId: string,
  status: number,
  code: string,
  message: string,
  fields?: FieldErrors,
  headers?: HeadersInit,
): Response {
  const body: ApiFailure = { success: false, error: { code, message, ...(fields ? { fields } : {}) }, requestId };
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

export function requestId(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

function parseValidated<T>(value: unknown, schema: z.ZodType<T>): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path.map(String).join(".") || "_form";
    if (!fields[field]) fields[field] = issue.message;
  }
  throw new RequestError(422, "VALIDATION_FAILED", "Please check your information and try again.", fields);
}

export async function parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "UNSUPPORTED_MEDIA_TYPE", "Please send JSON.");
  }
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new RequestError(400, "INVALID_JSON", "Please provide valid JSON.");
  }
  return parseValidated(value, schema);
}

export function parseQuery<T>(request: Request, schema: z.ZodType<T>): T {
  const entries: [string, string][] = [];
  const seen = new Set<string>();
  for (const [key, value] of new URL(request.url).searchParams) {
    if (seen.has(key)) {
      throw new RequestError(400, "INVALID_QUERY", "Please provide valid query parameters.");
    }
    seen.add(key);
    entries.push([key, value]);
  }
  return parseValidated(Object.fromEntries(entries), schema);
}

export function parsePath<T>(params: Record<string, string>, schema: z.ZodType<T>): T {
  return parseValidated(params, schema);
}

export class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: FieldErrors,
    public readonly headers?: HeadersInit,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

export { RequestError as HttpError };

export async function handleApi(request: Request, action: () => Promise<Response>): Promise<Response> {
  const id = requestId(request);
  try {
    return await action();
  } catch (error) {
    if (error instanceof RequestError) {
      if (error.status === 401 || error.status === 403 || error.status === 429) {
        console.warn(JSON.stringify({ event: "api_request_rejected", requestId: id, status: error.status, code: error.code }));
      }
      return failure(id, error.status, error.code, error.message, error.fields, error.headers);
    }
    console.error(JSON.stringify({
      event: "api_request_failed",
      requestId: id,
      code: "INTERNAL_ERROR",
      errorType: error instanceof Error ? error.name : "unknown",
    }));
    return failure(id, 500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
  }
}
