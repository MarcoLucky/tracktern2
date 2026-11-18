import { env } from "cloudflare:workers";
import { handleApi, parseJson, success } from "@/server/http";
import { createInstructorAccount, registrationInputSchema } from "@/server/auth/registration";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "registration");
    const input = await parseJson(request, registrationInputSchema);
    const data = await createInstructorAccount(env, input);
    return success(request, data, 201);
  });
}
