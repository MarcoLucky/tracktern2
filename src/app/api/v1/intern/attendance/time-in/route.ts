import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, requestId, success } from "@/server/http";
import { enforceRateLimit } from "@/server/rateLimit";
import { recordInternAttendanceAction } from "@/server/attendance/service";
import { z } from "zod";

const locationSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().min(0).max(1_000_000),
  capturedAt: z.string().datetime({ offset: true }),
}).strict();
const bodySchema = z.object({ location: locationSchema.optional() }).strict();

export function POST(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-action", actor.userId);
    const body = await parseJson(request, bodySchema);
    const attendance = await recordInternAttendanceAction(env, actor, "TIME_IN", requestId(request), body.location);
    return success(request, attendance, 201);
  });
}
