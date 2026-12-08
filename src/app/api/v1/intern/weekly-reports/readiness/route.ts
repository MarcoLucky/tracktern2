import { z } from "zod";
import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, parseQuery, success } from "@/server/http";
import { getInternWeeklyReadiness } from "@/server/accomplishments/weekly-service";

const querySchema = z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const query = parseQuery(request, querySchema);
    return success(request, await getInternWeeklyReadiness(env.DB, actor, query.weekStart));
  });
}
