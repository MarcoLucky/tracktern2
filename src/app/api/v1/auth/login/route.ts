import { z } from "zod";
import { env } from "cloudflare:workers";
import { appendSetCookie, createSession, sessionCookie } from "@/server/auth/session";
import { authenticatePasswordWithProof, resumePendingRegistration } from "@/server/auth/login";
import { beginLegacyVerification } from "@/server/auth/emailVerification";
import { registrationCookie } from "@/server/auth/registrationState";
import { enforceRateLimit } from "@/server/rateLimit";
import { failure, handleApi, parseJson, requestId, RequestError, success } from "@/server/http";

const loginInputSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(128),
}).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.AUTH_RATE_LIMITER, "login");
    const input = await parseJson(request, loginInputSchema);
    let proof: Awaited<ReturnType<typeof authenticatePasswordWithProof>>;
    try {
      proof = await authenticatePasswordWithProof(env.DB, input.email, input.password);
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      const pending = error.code === "EMAIL_NOT_VERIFIED"
        ? await beginLegacyVerification(env, input.email, input.password)
        : error.code === "INVALID_CREDENTIALS"
          ? await resumePendingRegistration(env, request.headers.get("cookie"), input.email, input.password)
          : null;
      if (!pending) throw error;
      return appendSetCookie(
        failure(requestId(request), 403, "EMAIL_NOT_VERIFIED", "Please verify your email before signing in."),
        await registrationCookie(env, pending),
      );
    }
    const { identity, passwordHash } = proof;
    const issued = await createSession(identity.id, env, request.headers.get("user-agent"), passwordHash);
    return appendSetCookie(
      success(request, identity),
      sessionCookie(issued.token, issued.expiresAt, env),
    );
  });
}
