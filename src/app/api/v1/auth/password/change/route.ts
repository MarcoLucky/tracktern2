import { env } from "cloudflare:workers";
import {
  appendSetCookie,
  requireActor,
  resolveSession,
  rotateSession,
  sessionCookie,
} from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import {
  changePassword,
  passwordChangeSchema,
} from "@/server/profiles/service";
import { handleApi, parseJson, RequestError, success } from "@/server/http";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "password-change");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, passwordChangeSchema);
    await changePassword(
      env,
      actor,
      input,
      request.headers.get("x-request-id") ?? crypto.randomUUID(),
    );
    const rotatedSession = await rotateSession(actor, env);
    if (!rotatedSession) {
      throw new RequestError(
        401,
        "UNAUTHENTICATED",
        "Your password was changed, but this session could not be refreshed. Please sign in again.",
      );
    }
    return appendSetCookie(
      success(request, { changed: true, signInRequired: false }),
      sessionCookie(rotatedSession.token, rotatedSession.expiresAt, env),
    );
  });
}
