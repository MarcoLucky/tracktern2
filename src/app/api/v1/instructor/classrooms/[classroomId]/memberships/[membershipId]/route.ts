import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, RequestError, requestId, success } from "@/server/http";
import { unenrollInstructorIntern } from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid(), membershipId: z.string().uuid() }).strict();

export async function DELETE(request: Request, context: { params: Promise<{ classroomId: string; membershipId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const result = await unenrollInstructorIntern(env.DB, actor, parsed.data.classroomId, parsed.data.membershipId, requestId(request));
    return success(request, result);
  });
}
