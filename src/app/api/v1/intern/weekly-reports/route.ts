import { env } from "cloudflare:workers";
import { requireActor, resolveSession } from "@/server/auth/session";
import { handleApi, success } from "@/server/http";
import { listInternWeeklyReports } from "@/server/accomplishments/weekly-service";

export async function GET(request: Request) {
  return handleApi(request, async () => {
    const actor = requireActor(await resolveSession(request.headers.get("cookie"), env));
    return success(request, await listInternWeeklyReports(env.DB, actor));
  });
}
