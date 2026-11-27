import { env } from "cloudflare:workers";
import {
  appendSetCookie,
  clearSessionCookie,
  requireActor,
  resolveSession,
} from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import {
  changePassword,
  passwordChangeSchema,
} from "@/server/profiles/service";
import { handleApi, parseJson, success } from "@/server/http";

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
    return appendSetCookie(
      success(request, { changed: true, signInRequired: true }),
      clearSessionCookie(env),
    );
  });
}
