import { env } from "cloudflare:workers";
import { requestPasswordReset } from "@/server/auth/passwordReset";
import { emailRequestSchema } from "@/server/auth/recoverySchemas";
import { handleApi, parseJson, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "password-forgot");
    const input = await parseJson(request, emailRequestSchema);
    await requestPasswordReset(env, input.email);
    return success(request, { requested: true });
  });
}
