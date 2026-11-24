import { env } from "cloudflare:workers";
import { resolveSession, requireActor } from "@/server/auth/session";
import { z } from "zod";
import { handleApi, parseQuery, success } from "@/server/http";
import { listInternAccomplishments } from "@/server/accomplishments/service";

const querySchema = z.object({
  dailyPage: z.coerce.number().int().min(1).max(100_000).default(1),
  weeklyPage: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const query = parseQuery(request, querySchema);
    return success(request, await listInternAccomplishments(env.DB, actor, query));
  });
}
