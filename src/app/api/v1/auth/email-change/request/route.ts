import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import {
  emailChangeRequestSchema,
  requestEmailChange,
} from "@/server/profiles/service";
import { handleApi, parseJson, success } from "@/server/http";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "email-change-request");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const input = await parseJson(request, emailChangeRequestSchema);
    await requestEmailChange(env, actor, input);
    return success(request, {
      requested: true,
      pendingEmail: input.newEmail.trim().toLowerCase(),
    });
  });
}
