import { env } from "cloudflare:workers";
import { confirmRegistrationVerification } from "@/server/auth/emailVerification";
import { verificationCodeSchema } from "@/server/auth/recoverySchemas";
import { clearRegistrationCookie, readRegistrationCookie } from "@/server/auth/registrationState";
import { appendSetCookie, sessionCookie } from "@/server/auth/session";
import { handleApi, parseJson, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "verification-confirm");
    const input = await parseJson(request, verificationCodeSchema);
    const pending = await readRegistrationCookie(env, request.headers.get("cookie"));
    const session = await confirmRegistrationVerification(env, pending, input.code, undefined, request.headers.get("user-agent"));
    return appendSetCookie(
      appendSetCookie(success(request, { verified: true, role: session.role }), sessionCookie(session.token, session.expiresAt, env)),
      clearRegistrationCookie(env),
    );
  });
}
