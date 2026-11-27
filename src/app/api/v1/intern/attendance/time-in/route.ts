import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, requestId, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";
import { recordInternAttendanceAction } from "@/server/attendance/service";

export function POST(request: Request) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-action");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const attendance = await recordInternAttendanceAction(env, actor, "TIME_IN", requestId(request));
    return success(request, attendance, 201);
  });
}
