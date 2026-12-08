import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, requestId, success } from "@/server/http";
import {
  getClassroomWeeklyReportSettings,
  updateClassroomWeeklyReportSettings,
} from "@/server/accomplishments/weekly-service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const bodySchema = z.object({ dueDay: z.number().int().min(1).max(7) }).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await getClassroomWeeklyReportSettings(env.DB, actor, parsed.data.classroomId));
  });
}

export async function PUT(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, bodySchema);
    return success(request, await updateClassroomWeeklyReportSettings(
      env.DB,
      actor,
      parsed.data.classroomId,
      input.dueDay,
      requestId(request),
    ));
  });
}
