import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, success } from "@/server/http";
import { getInstructorClassroomRoster } from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const roster = await getInstructorClassroomRoster(env.DB, actor, parsed.data.classroomId);
    return success(request, roster);
  });
}
