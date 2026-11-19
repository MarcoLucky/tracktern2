import { env } from "cloudflare:workers";
import { resendRegistrationVerification } from "@/server/auth/emailVerification";
import { readRegistrationCookie, registrationCookie } from "@/server/auth/registrationState";
import { appendSetCookie } from "@/server/auth/session";
import { handleApi, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "verification-resend");
    const pending = await readRegistrationCookie(env, request.headers.get("cookie"));
    const updated = await resendRegistrationVerification(env, pending);
    return appendSetCookie(success(request, { requested: true }), await registrationCookie(env, updated));
  });
}
