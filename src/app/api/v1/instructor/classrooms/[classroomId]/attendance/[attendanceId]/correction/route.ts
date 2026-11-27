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
  approvedTimeInLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  approvedTimeOutLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  feedback: z.string().trim().max(1_000).optional().default(""),
}).strict().superRefine((body, context) => {
  if (body.decision === "APPROVE" && (!body.approvedTimeInLocal || !body.approvedTimeOutLocal)) {
    context.addIssue({ code: "custom", path: ["approvedTimeInLocal"], message: "Choose approved time-in and time-out values." });
  }
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string; attendanceId: string }> },
) {
  return handleApi(request, async () => {
    await enforceRateLimit(request, env.OTP_RATE_LIMITER, "attendance-review");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsedPath = pathSchema.safeParse(await context.params);
    if (!parsedPath.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, bodySchema);
    const attendance = await reviewInstructorAttendanceCorrection(
      env,
      actor,
      parsedPath.data.classroomId,
      parsedPath.data.attendanceId,
      input.decision,
      input.approvedTimeInLocal,
      input.approvedTimeOutLocal,
      input.feedback,
      requestId(request),
    );
    return success(request, attendance);
  });
}
