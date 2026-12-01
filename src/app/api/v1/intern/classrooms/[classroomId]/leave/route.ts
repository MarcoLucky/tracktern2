import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, requestId, success } from "@/server/http";
import { leaveInternClassroom } from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();

export async function DELETE(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const result = await leaveInternClassroom(env.DB, actor, parsed.data.classroomId, requestId(request));
    return success(request, result);
  });
}
