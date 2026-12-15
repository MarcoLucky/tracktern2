import { z } from "zod";
import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { handleApi, parseQuery, RequestError, success } from "@/server/http";
import { listInstructorSubmissions } from "@/server/requirements/service";

const pathSchema = z.object({ requirementId: z.string().uuid() }).strict();
const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
}).strict();

export async function GET(request: Request, context: { params: Promise<{ requirementId: string }> }) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const parsed = pathSchema.safeParse(await context.params);
    if (!parsed.success) throw new RequestError(404, "NOT_FOUND", "The requested resource was not found.");
    const query = parseQuery(request, querySchema);
    const result = await listInstructorSubmissions(env.DB, actor, parsed.data.requirementId, query);
    return success(request, result, 200, { pagination: result.pagination });
  });
}
