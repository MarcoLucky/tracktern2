import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, RequestError, success } from "@/server/http";
import { getInstructorClassroomRoster } from "@/server/classrooms/service";

const pathSchema = z.object({ classroomId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const roster = await getInstructorClassroomRoster(env.DB, actor, parsed.data.classroomId, query);
    const { pagination, ...data } = roster;
    return success(request, data, 200, { pagination });
  });
}
