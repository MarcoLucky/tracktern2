import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, requestId, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";
import { undoInternAttendanceTimeIn } from "@/server/attendance/service";

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-action", actor.userId);
    await undoInternAttendanceTimeIn(env, actor, requestId(request));
    return success(request, { undone: true });
  });
}
