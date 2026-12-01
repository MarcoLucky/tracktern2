import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, success } from "@/server/http";
import { respondToClassroomInstructorInvitation } from "@/server/classrooms/co-instructors";

const pathSchema = z.object({ classroomId: z.string().uuid(), assignmentId: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ classroomId: string; assignmentId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const path = pathSchema.safeParse(await context.params);
    if (!path.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await respondToClassroomInstructorInvitation(env.DB, path.data.classroomId, path.data.assignmentId, actor, "ACCEPT"));
  });
}
