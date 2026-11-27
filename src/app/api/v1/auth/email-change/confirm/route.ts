import { env } from "cloudflare:workers";
import {
  appendSetCookie,
  clearSessionCookie,
  requireActor,
  resolveSession,
} from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import {
  confirmEmailChange,
  emailChangeConfirmSchema,
} from "@/server/profiles/service";
import { handleApi, parseJson, success } from "@/server/http";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "email-change-confirm");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, emailChangeConfirmSchema);
    await confirmEmailChange(
      env,
      actor,
      input,
      request.headers.get("x-request-id") ?? crypto.randomUUID(),
    );
    return appendSetCookie(
      success(request, { changed: true, signInRequired: true }),
      clearSessionCookie(env),
    );
  });
}
