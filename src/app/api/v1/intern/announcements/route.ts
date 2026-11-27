import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, success } from "@/server/http";
import { listInternAnnouncements } from "@/server/announcements/service";

const querySchema = z.object({
  classroomId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
}).strict();

export function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const query = parseQuery(request, querySchema);
    const result = await listInternAnnouncements(env.DB, actor, query);
    return success(request, result.announcements, 200, { pagination: result.pagination });
  });
}
