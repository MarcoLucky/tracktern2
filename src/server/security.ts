import { failure } from "./http";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const allowedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const allowedHeaders = new Set(["content-type", "x-ternskool-request"]);

function rejectRequest(requestId: string): Response {
  console.warn(JSON.stringify({ event: "request_rejected", requestId, status: 403, code: "FORBIDDEN" }));
  return failure(requestId, 403, "FORBIDDEN", "The request could not be verified.");
}

export function checkMutation(request: Request, requestId: string): Response | null {
  const url = new URL(request.url);
  const isApiRequest = url.pathname.startsWith("/api/v1/");

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  let source: string | null = origin;
  try {
    if (!source && referer) source = new URL(referer).origin;
  } catch {
    return rejectRequest(requestId);
  }

  const isGoogleOAuthCallback = request.method === "GET"
    && ["/api/v1/auth/google/callback", "/api/v1/intern/drive/callback"].includes(url.pathname)
    && (source === null || source === "https://accounts.google.com");
  if ((isApiRequest || !safeMethods.has(request.method)) && source && source !== url.origin && !isGoogleOAuthCallback) {
    return rejectRequest(requestId);
  }

  if (request.method === "OPTIONS" && isApiRequest) {
    const requestedMethod = request.headers.get("access-control-request-method")?.toUpperCase();
    const requestedHeaders = (request.headers.get("access-control-request-headers") ?? "")
      .split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
    if (
      origin !== url.origin ||
      !requestedMethod ||
      !allowedMethods.has(requestedMethod) ||
      requestedHeaders.some((header) => !allowedHeaders.has(header))
    ) {
      return rejectRequest(requestId);
    }

    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": url.origin,
        "Access-Control-Allow-Methods": [...allowedMethods].join(", "),
        "Access-Control-Allow-Headers": [...allowedHeaders].join(", "),
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store",
        "Vary": "Origin",
      },
    });
  }

  if (safeMethods.has(request.method)) return null;
  if (source !== url.origin || request.headers.get("x-ternskool-request") !== "1") {
    return rejectRequest(requestId);
  }
  return null;
}

export function contentSecurityPolicy(nonce: string): string {
  return `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tiles.openfreemap.org; connect-src 'self' https://tiles.openfreemap.org https://photon.komoot.io; worker-src 'self'`;
}

export function secureResponse(response: Response, request: Request, requestId: string, nonce: string): Response {
  const headers = new Headers(response.headers);
  const url = new URL(request.url);
  const isInlinePrivateFilePreview = /^\/api\/v1\/files\/[0-9a-f-]+\/download$/i.test(url.pathname)
    && url.searchParams.get("inline") === "1"
    && headers.get("content-disposition")?.toLowerCase().startsWith("inline;")
    && (headers.get("content-type")?.startsWith("image/") || headers.get("content-type") === "application/pdf");
  if (!headers.has("Content-Security-Policy")) headers.set("Content-Security-Policy", contentSecurityPolicy(nonce));
  headers.set("X-Frame-Options", isInlinePrivateFilePreview ? "SAMEORIGIN" : "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  headers.set("X-Request-Id", requestId);
  if (url.pathname.startsWith("/api/v1/")) headers.set("Cache-Control", "no-store");
  headers.delete("Access-Control-Allow-Credentials");
  if (request.headers.get("origin") === url.origin) {
    headers.set("Access-Control-Allow-Origin", url.origin);
    const vary = headers.get("Vary")?.split(",").map((value) => value.trim()).filter(Boolean) ?? [];
    if (!vary.some((value) => value.toLowerCase() === "origin")) vary.push("Origin");
    headers.set("Vary", vary.join(", "));
  } else {
    headers.delete("Access-Control-Allow-Origin");
  }
  if (request.method !== "OPTIONS") {
    headers.delete("Access-Control-Allow-Methods");
    headers.delete("Access-Control-Allow-Headers");
  }
  if (headers.get("content-type")?.includes("text/html")) headers.set("Cache-Control", "private, no-store");
  if (new URL(request.url).protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
