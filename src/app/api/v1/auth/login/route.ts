import { z } from "zod";
import { env } from "cloudflare:workers";
import { appendSetCookie, createSession, sessionCookie } from "@/server/auth/session";
import { authenticatePassword } from "@/server/auth/login";
import { enforceRateLimit } from "@/server/rateLimit";
import { handleApi, parseJson, success } from "@/server/http";

const loginInputSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(128),
}).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "login");
    const input = await parseJson(request, loginInputSchema);
    const identity = await authenticatePassword(env.DB, input.email, input.password);
    const issued = await createSession(identity.id, env, request.headers.get("user-agent"));
    return appendSetCookie(
      success(request, identity),
      sessionCookie(issued.token, issued.expiresAt, env),
    );
  });
}
