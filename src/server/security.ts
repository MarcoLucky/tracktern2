import { failure } from "./http";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function checkMutation(request: Request, requestId: string): Response | null {
  if (safeMethods.has(request.method)) return null;

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  let source: string | null = null;
  try {
    source = origin ?? (referer ? new URL(referer).origin : null);
  } catch {
    source = null;
  }
  if (source !== new URL(request.url).origin || request.headers.get("x-tracktern-request") !== "1") {
    return failure(requestId, 403, "FORBIDDEN", "The request could not be verified.");
  }
  return null;
}

export function contentSecurityPolicy(nonce: string): string {
  return `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'`;
}

export function secureResponse(response: Response, request: Request, requestId: string, nonce: string): Response {
  const headers = new Headers(response.headers);
  headers.append("Content-Security-Policy", contentSecurityPolicy(nonce));
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Request-Id", requestId);
  if (headers.get("content-type")?.includes("text/html")) headers.set("Cache-Control", "private, no-store");
  if (new URL(request.url).protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
