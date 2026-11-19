import { env } from "cloudflare:workers";
import { handleApi, parseJson, success } from "@/server/http";
import { createInstructorAccount, registrationInputSchema } from "@/server/auth/registration";
import { enforceRateLimit } from "@/server/rateLimit";
import { registrationCookie } from "@/server/auth/registrationState";
import { appendSetCookie } from "@/server/auth/session";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "registration");
    const input = await parseJson(request, registrationInputSchema);
    const pending = await createInstructorAccount(env, input);
    return appendSetCookie(success(request, { role: pending.role }, 201), await registrationCookie(env, pending));
  });
}
