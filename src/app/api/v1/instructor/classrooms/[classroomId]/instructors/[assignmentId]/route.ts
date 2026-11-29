import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import {
  removeClassroomInstructor,
  updateClassroomInstructorPermission,
} from "@/server/classrooms/co-instructors";

const pathSchema = z.object({ classroomId: z.string().uuid(), assignmentId: z.string().uuid() }).strict();
const updateSchema = z.object({ permission: z.enum(["VIEW_ONLY", "EDIT"]) }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ classroomId: string; assignmentId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const path = pathSchema.safeParse(await context.params);
    if (!path.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, updateSchema);
    return success(request, await updateClassroomInstructorPermission(env.DB, path.data.classroomId, path.data.assignmentId, actor.userId, input.permission));
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ classroomId: string; assignmentId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const path = pathSchema.safeParse(await context.params);
    if (!path.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await removeClassroomInstructor(env.DB, path.data.classroomId, path.data.assignmentId, actor.userId));
  });
}
