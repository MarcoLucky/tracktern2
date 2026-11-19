import { env } from "cloudflare:workers";
import { verifyPasswordReset } from "@/server/auth/passwordReset";
import { codeRequestSchema } from "@/server/auth/recoverySchemas";
import { handleApi, parseJson, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "password-verify");
    const input = await parseJson(request, codeRequestSchema);
    await verifyPasswordReset(env, input.email, input.code);
    return success(request, { verified: true });
  });
}
