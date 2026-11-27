import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { requestInternAttendanceCorrection } from "@/server/attendance/service";

const pathSchema = z.object({ attendanceId: z.string().uuid() }).strict();
const bodySchema = z.object({
  requestedTimeInLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  requestedTimeOutLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  reason: z.string().trim().min(5).max(1_000),
}).strict();

export async function POST(request: Request, context: { params: Promise<{ attendanceId: string }> }) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-review");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsedPath = pathSchema.safeParse(await context.params);
    if (!parsedPath.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, bodySchema);
    const attendance = await requestInternAttendanceCorrection(
      env,
      actor,
      parsedPath.data.attendanceId,
      input.requestedTimeInLocal,
      input.requestedTimeOutLocal,
      input.reason,
      requestId(request),
    );
    return success(request, attendance);
  });
}
