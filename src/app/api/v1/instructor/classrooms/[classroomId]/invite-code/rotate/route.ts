import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, requestId, success } from "@/server/http";
import { rotateInstructorClassroomInviteCode } from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await rotateInstructorClassroomInviteCode(env.DB, actor, parsed.data.classroomId, requestId(request)));
  });
}
