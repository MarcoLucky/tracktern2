import type { ApiFailure, ApiSuccess, FieldErrors } from "@/shared/api";

export function success<T>(request: Request, data: T, status = 200): Response {
  const body: ApiSuccess<T> = { success: true, data, requestId: requestId(request) };
  return Response.json(body, { status });
}

export function failure(requestId: string, status: number, code: string, message: string, fields?: FieldErrors): Response {
  const body: ApiFailure = { success: false, error: { code, message, ...(fields ? { fields } : {}) }, requestId };
  return Response.json(body, { status });
}

export function requestId(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export async function parseJson<T>(request: Request, validate: (value: unknown) => T): Promise<T> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "UNSUPPORTED_MEDIA_TYPE", "Please send JSON.");
  }
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new RequestError(400, "INVALID_JSON", "Please provide valid JSON.");
  }
  return validate(value);
}

export class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: FieldErrors,
  ) {
    super(message);
  }
}

export async function handleApi(request: Request, action: () => Promise<Response>): Promise<Response> {
  const id = requestId(request);
  try {
    return await action();
  } catch (error) {
    if (error instanceof RequestError) {
      return failure(id, error.status, error.code, error.message, error.fields);
    }
    console.error(JSON.stringify({ event: "api_request_failed", requestId: id }));
    return failure(id, 500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
  }
}
