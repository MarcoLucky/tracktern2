import { env } from "cloudflare:workers";
import { beginGoogleOAuth, GoogleOAuthError } from "@/server/auth/google";
import { enforceRateLimit } from "@/server/rateLimit";
import { handleApi, RequestError } from "@/server/http";

export function GET(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "google_oauth");
    try {
      return await beginGoogleOAuth(request, env);
    } catch (error) {
      if (error instanceof GoogleOAuthError) {
        throw new RequestError(
          error.code === "oauth_not_configured" ? 503 : 400,
          error.code.toUpperCase(),
          error.code === "oauth_not_configured"
            ? "Google sign-in is not available right now."
            : "Google sign-in could not be started.",
        );
      }
      throw error;
    }
  });
}
