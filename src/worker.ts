import handler from "vinext/server/fetch-handler";
import { failure, RequestError } from "./server/http";
import { checkMutation, contentSecurityPolicy, secureResponse } from "./server/security";

export default {
  async fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> {
    const id = crypto.randomUUID();
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const rejected = checkMutation(request, id);
    if (rejected) return secureResponse(rejected, request, id, nonce);

    const headers = new Headers(request.headers);
    headers.set("x-request-id", id);
    headers.set("content-security-policy", contentSecurityPolicy(nonce));
    try {
      let response = await handler.fetch(new Request(request, { headers }), env, ctx);
      if (new URL(request.url).pathname.startsWith("/api/v1/") && response.status >= 400) {
        const retryAfter = response.headers.get("retry-after");
        const errorHeaders = retryAfter ? { "Retry-After": retryAfter } : undefined;
        const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
        if (response.status >= 500 && !isJson) {
          response = failure(id, response.status, "INTERNAL_ERROR", "Something went wrong. Please try again.", undefined, errorHeaders);
        } else if (!isJson) {
          response = failure(id, response.status, "REQUEST_FAILED", "The request could not be completed.", undefined, errorHeaders);
        }
      }
      return secureResponse(response, request, id, nonce);
    } catch (error) {
      if (error instanceof RequestError) {
        return secureResponse(failure(id, error.status, error.code, error.message, error.fields), request, id, nonce);
      }
      console.error(JSON.stringify({ event: "request_failed", requestId: id }));
      return secureResponse(failure(id, 500, "INTERNAL_ERROR", "Something went wrong. Please try again."), request, id, nonce);
    }
  },
};
