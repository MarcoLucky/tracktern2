import { env } from "cloudflare:workers";
import { z } from "zod";
import { requireActor, resolveSession } from "@/server/auth/session";
import { getInternArchiveSection } from "@/server/classrooms/archive-view";
import { handleApi, parseQuery, RequestError, success } from "@/server/http";

const querySchema = z.object({ section: z.enum(["announcements", "requirements", "accomplishments"]), page: z.coerce.number().int().min(1).max(100000).default(1) }).strict();

export function GET(request: Request, context: { params: Promise<{ classroomId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { classroomId } = await context.params;
    if (!z.string().uuid().safeParse(classroomId).success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const { section, page } = parseQuery(request, querySchema);
    return success(request, await getInternArchiveSection(env.DB, actor, classroomId, section, page));
  });
}
