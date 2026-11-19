import { env } from "cloudflare:workers";
import { GoogleOAuthError, googleOAuthErrorResponse, finishGoogleOAuth } from "@/server/auth/google";
import { enforceRateLimit } from "@/server/rateLimit";
import { RequestError } from "@/server/http";

export async function GET(request: Request): Promise<Response> {
  try {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "google_oauth_callback");
    return await finishGoogleOAuth(request, env);
  } catch (error) {
    if (!(error instanceof GoogleOAuthError) && !(error instanceof RequestError)) {
      console.error(JSON.stringify({
        event: "google_oauth_callback_failed",
        requestId: request.headers.get("x-request-id"),
        errorType: error instanceof Error ? error.name : "unknown",
      }));
    }
    const response = googleOAuthErrorResponse(request, error, env);
    if (error instanceof RequestError && error.headers) {
      new Headers(error.headers).forEach((value, key) => response.headers.set(key, value));
    }
    return response;
  }
}
