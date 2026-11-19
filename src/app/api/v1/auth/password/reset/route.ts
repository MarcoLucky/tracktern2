import { env } from "cloudflare:workers";
import { completePasswordReset } from "@/server/auth/passwordReset";
import { passwordResetSchema } from "@/server/auth/recoverySchemas";
import { handleApi, parseJson, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "password-reset");
    const input = await parseJson(request, passwordResetSchema);
    await completePasswordReset(env, input);
    return success(request, { reset: true });
  });
}
