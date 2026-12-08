import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { enforceRateLimit } from "@/server/rateLimit";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { reviewInstructorAttendanceCorrection } from "@/server/attendance/service";

const pathSchema = z.object({
  classroomId: z.string().uuid(),
  attendanceId: z.string().uuid(),
}).strict();
const bodySchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  feedback: z.string().trim().max(1_000).optional().default(""),
}).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string; attendanceId: string }> },
) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-review", actor.userId);
    const parsedPath = pathSchema.safeParse(await context.params);
    if (!parsedPath.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, bodySchema);
    const attendance = await reviewInstructorAttendanceCorrection(
      env,
      actor,
      parsedPath.data.classroomId,
      parsedPath.data.attendanceId,
      input.decision,
      input.feedback,
      requestId(request),
    );
    return success(request, attendance);
  });
}
