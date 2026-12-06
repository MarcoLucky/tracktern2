import { env } from "cloudflare:workers";
import { z } from "zod";
import { resolveSession, requireActor } from "@/server/auth/session";
import { getInternAccomplishmentCalendar } from "@/server/accomplishments/daily-service";
import { handleApi, parseQuery, success } from "@/server/http";

const querySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).strict();

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    const { month } = parseQuery(request, querySchema);
    return success(request, await getInternAccomplishmentCalendar(env.DB, actor, month));
  });
}
