import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseJson, RequestError, success } from "@/server/http";
import {
  addClassroomInstructor,
  listClassroomInstructors,
} from "@/server/classrooms/co-instructors";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const createSchema = z.object({
  email: z.string().trim().email().max(254),
  permission: z.enum(["VIEW_ONLY", "EDIT"]),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const path = pathSchema.safeParse(await context.params);
    if (!path.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    return success(request, await listClassroomInstructors(env.DB, path.data.classroomId, actor.userId));
  });
}

export async function POST(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const path = pathSchema.safeParse(await context.params);
    if (!path.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const input = await parseJson(request, createSchema);
    return success(request, await addClassroomInstructor(env.DB, path.data.classroomId, actor.userId, input.email, input.permission), 201);
  });
}
