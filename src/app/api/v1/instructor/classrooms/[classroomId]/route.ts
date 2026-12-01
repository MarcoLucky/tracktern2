import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import { COURSE_OPTIONS } from "@/shared/courses";
import {
  getInstructorClassroomDetail,
  updateInstructorClassroom,
} from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const targetHoursSchema = z.number().positive().refine(
  (hours) => Number.isSafeInteger(hours * 60),
  { message: "Enter target hours in whole-minute increments." },
);
const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  course: z.enum(COURSE_OPTIONS).optional(),
  targetHours: targetHoursSchema.optional(),
  semester: z.string().trim().min(1).max(60).optional(),
  academicYear: z.string().trim().min(1).max(20).optional(),
  dailyReportUnsubmitHours: z.number().int().min(0).max(720).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Provide at least one classroom setting to update.",
}).transform(({ targetHours, ...details }) => ({
  ...details,
  ...(targetHours === undefined ? {} : { targetMinutes: targetHours * 60 }),
}));

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await getInstructorClassroomDetail(env.DB, actor, parsed.data.classroomId));
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, updateSchema);
    return success(request, await updateInstructorClassroom(env.DB, actor, parsed.data.classroomId, input, requestId(request)));
  });
}
